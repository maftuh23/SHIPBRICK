import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { signingCredentials, type CredentialKind } from "../db/schema.js";
import { encryptSecret, sha256Fingerprint } from "../lib/crypto.js";

export const signingRouter = new Hono();

const uploadCredentialSchema = z.object({
  platform: z.enum(["android", "ios"]),
  kind: z.enum([
    "android_keystore",
    "google_play_service_account",
    "apple_app_store_connect_api",
    "ios_distribution_cert",
    "ios_provisioning_profile",
    "fastlane_match_key",
  ]),
  label: z.string().min(2).max(120),
  fileName: z.string().max(160).optional().default(""),
  replaceExistingOfKind: z.boolean().optional().default(true),
  // Structured secret payload depending on `kind`
  payload: z.record(z.string()),
});

function validateAndExtractMetadata(
  kind: CredentialKind,
  payload: Record<string, string>
): { ok: true; metadata: Record<string, string>; note: string } | { ok: false; error: string } {
  switch (kind) {
    case "android_keystore": {
      if (!payload.keystoreBase64?.trim()) {
        return { ok: false, error: "File Keystore (.jks/.keystore) wajib diupload." };
      }
      if (!payload.storePassword || !payload.keyAlias || !payload.keyPassword) {
        return {
          ok: false,
          error: "Store Password, Key Alias, dan Key Password wajib diisi.",
        };
      }
      return {
        ok: true,
        metadata: {
          keyAlias: payload.keyAlias.trim(),
          sizeKb: `${Math.max(1, Math.round((payload.keystoreBase64.length * 0.75) / 1024))} KB`,
        },
        note: `Keystore siap didekode ke android/app/upload-keystore.jks (alias: ${payload.keyAlias.trim()}).`,
      };
    }

    case "google_play_service_account": {
      const rawJson = payload.serviceAccountJson?.trim();
      if (!rawJson) {
        return { ok: false, error: "Isi file Google Play Service Account JSON wajib diisi." };
      }
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        if (
          parsed.type !== "service_account" ||
          typeof parsed.client_email !== "string" ||
          typeof parsed.private_key !== "string"
        ) {
          return {
            ok: false,
            error:
              "JSON tidak valid: wajib memiliki field 'type: service_account', 'client_email', dan 'private_key'.",
          };
        }
        return {
          ok: true,
          metadata: {
            clientEmail: parsed.client_email,
            projectId:
              typeof parsed.project_id === "string" ? parsed.project_id : "-",
          },
          note: `Service Account tervalidasi untuk Fastlane Supply (${parsed.client_email}).`,
        };
      } catch {
        return {
          ok: false,
          error: "File bukan JSON yang valid. Pastikan upload file .json dari Google Cloud Console.",
        };
      }
    }

    case "apple_app_store_connect_api": {
      const keyId = payload.keyId?.trim();
      const issuerId = payload.issuerId?.trim();
      const p8Content = payload.p8Content?.trim();
      if (!keyId || !issuerId || !p8Content) {
        return {
          ok: false,
          error: "Key ID, Issuer ID, dan isi file AuthKey_*.p8 wajib diisi.",
        };
      }
      if (!p8Content.includes("BEGIN PRIVATE KEY")) {
        return {
          ok: false,
          error: "File .p8 harus berisi PEM private key (-----BEGIN PRIVATE KEY-----).",
        };
      }
      return {
        ok: true,
        metadata: {
          keyId,
          issuerId,
        },
        note: `App Store Connect API Key (${keyId}) siap untuk upload TestFlight & App Store tanpa 2FA.`,
      };
    }

    case "ios_distribution_cert": {
      if (!payload.p12Base64?.trim() || !payload.p12Password) {
        return {
          ok: false,
          error: "File sertifikat .p12 dan password-nya wajib diisi.",
        };
      }
      return {
        ok: true,
        metadata: {
          certType: "Apple Distribution (.p12)",
          sizeKb: `${Math.max(1, Math.round((payload.p12Base64.length * 0.75) / 1024))} KB`,
        },
        note: "Sertifikat .p12 terenkripsi AES-256-GCM dan siap diimport ke ephemeral macOS Keychain.",
      };
    }

    case "ios_provisioning_profile": {
      if (!payload.profileBase64?.trim() || !payload.profileName?.trim()) {
        return {
          ok: false,
          error: "File .mobileprovision dan nama Provisioning Profile wajib diisi.",
        };
      }
      return {
        ok: true,
        metadata: {
          profileName: payload.profileName.trim(),
          profileUuid: payload.profileUuid?.trim() || "auto-detected-in-ci",
          bundleId: payload.bundleId?.trim() || "-",
        },
        note: `Provisioning Profile '${payload.profileName.trim()}' siap dipasang pada ExportOptions.plist.`,
      };
    }

    case "fastlane_match_key": {
      if (!payload.matchPassword?.trim()) {
        return { ok: false, error: "MATCH_PASSWORD wajib diisi." };
      }
      return {
        ok: true,
        metadata: {
          matchRepo: payload.matchGitUrl?.trim() || "Configured in workflow",
        },
        note: "Fastlane Match encryption password terenkripsi.",
      };
    }
  }
}

// GET /api/signing/project/:projectId
signingRouter.get("/project/:projectId", async (c) => {
  const projectId = c.req.param("projectId");
  const rows = await db
    .select({
      id: signingCredentials.id,
      projectId: signingCredentials.projectId,
      platform: signingCredentials.platform,
      kind: signingCredentials.kind,
      label: signingCredentials.label,
      fileName: signingCredentials.fileName,
      metadata: signingCredentials.metadata,
      fingerprint: signingCredentials.fingerprint,
      isValid: signingCredentials.isValid,
      validationNote: signingCredentials.validationNote,
      createdAt: signingCredentials.createdAt,
      updatedAt: signingCredentials.updatedAt,
    })
    .from(signingCredentials)
    .where(eq(signingCredentials.projectId, projectId))
    .orderBy(desc(signingCredentials.updatedAt));

  return c.json({ credentials: rows });
});

// POST /api/signing/project/:projectId
signingRouter.post(
  "/project/:projectId",
  zValidator("json", uploadCredentialSchema),
  async (c) => {
    const projectId = c.req.param("projectId");
    const body = c.req.valid("json");

    const validation = validateAndExtractMetadata(body.kind, body.payload);
    if (!validation.ok) {
      return c.json({ error: validation.error }, 400);
    }

    const serialized = JSON.stringify(body.payload);
    const encryptedPayload = encryptSecret(serialized);
    const fingerprint = sha256Fingerprint(serialized);

    if (body.replaceExistingOfKind) {
      await db
        .delete(signingCredentials)
        .where(
          and(
            eq(signingCredentials.projectId, projectId),
            eq(signingCredentials.kind, body.kind)
          )
        );
    }

    const [created] = await db
      .insert(signingCredentials)
      .values({
        projectId,
        platform: body.platform,
        kind: body.kind,
        label: body.label,
        fileName: body.fileName,
        encryptedPayload,
        metadata: validation.metadata,
        fingerprint,
        isValid: true,
        validationNote: validation.note,
      })
      .returning({
        id: signingCredentials.id,
        projectId: signingCredentials.projectId,
        platform: signingCredentials.platform,
        kind: signingCredentials.kind,
        label: signingCredentials.label,
        fileName: signingCredentials.fileName,
        metadata: signingCredentials.metadata,
        fingerprint: signingCredentials.fingerprint,
        isValid: signingCredentials.isValid,
        validationNote: signingCredentials.validationNote,
        createdAt: signingCredentials.createdAt,
        updatedAt: signingCredentials.updatedAt,
      });

    return c.json({ credential: created }, 201);
  }
);

// DELETE /api/signing/:id
signingRouter.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const [deleted] = await db
    .delete(signingCredentials)
    .where(eq(signingCredentials.id, id))
    .returning();
  if (!deleted) return c.json({ error: "Kredensial tidak ditemukan" }, 404);
  return c.json({ deleted: true, id });
});

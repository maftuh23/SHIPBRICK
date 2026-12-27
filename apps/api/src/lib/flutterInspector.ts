import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export interface FlutterProjectInspectionResult {
  folderName: string;
  isFlutterProject: boolean;
  detectedProjectType?: "flutter" | "kotlin" | "java";
  detectedGitProvider?: "gitlab" | "github";
  name?: string;
  description?: string;
  flutterVersion?: string;
  androidPackageName?: string;
  iosBundleId?: string;
  appleTeamId?: string;
  currentVersionName?: string;
  lastBuildNumber?: number;
  gitlabHost?: string;
  gitlabProjectId?: string;
  gitlabDefaultBranch?: string;
  detectedFields: string[];
  warnings: string[];
}

export interface FlutterProjectFiles {
  folderName: string;
  pubspecYaml?: string;
  fvmrc?: string;
  fvmConfigJson?: string;
  toolVersions?: string;
  androidBuildGradleKts?: string;
  androidBuildGradle?: string;
  androidManifestXml?: string;
  androidStringsXml?: string;
  // Native Android (Java / Kotlin) root-level paths
  rootBuildGradleKts?: string;
  rootBuildGradle?: string;
  settingsGradleKts?: string;
  settingsGradle?: string;
  nativeAppBuildGradleKts?: string;
  nativeAppBuildGradle?: string;
  nativeAndroidManifestXml?: string;
  nativeAndroidStringsXml?: string;
  gradleWrapperProperties?: string;
  iosPbxproj?: string;
  iosInfoPlist?: string;
  gitConfig?: string;
  gitHead?: string;
}

function humanizeAppName(raw: string): string {
  return raw
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function unquoteYaml(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parsePubspec(content: string): {
  isFlutter: boolean;
  name?: string;
  description?: string;
  versionName?: string;
  buildNumber?: number;
  flutterVersionConstraint?: string;
} {
  const lines = content.split(/\r?\n/);
  const isFlutter =
    /^\s*sdk:\s*flutter\b/m.test(content) || /^flutter:\s*$/m.test(content);

  let name: string | undefined;
  let description: string | undefined;
  let versionName: string | undefined;
  let buildNumber: number | undefined;
  let flutterVersionConstraint: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!name && /^name:\s*(.+)$/.test(line)) {
      const m = line.match(/^name:\s*([^#\n]+)/);
      if (m) name = unquoteYaml(m[1]);
    }

    if (!description && /^description:\s*(.*)$/.test(line)) {
      const m = line.match(/^description:\s*(.*)$/);
      const rawVal = (m?.[1] || "").trim();
      if (rawVal === ">" || rawVal === ">-" || rawVal === "|" || rawVal === "|-") {
        const collected: string[] = [];
        for (let j = i + 1; j < lines.length; j++) {
          if (/^\s+\S/.test(lines[j])) {
            collected.push(lines[j].trim());
          } else if (lines[j].trim() === "") {
            continue;
          } else {
            break;
          }
        }
        if (collected.length > 0) {
          description = collected.join(" ").trim();
        }
      } else if (rawVal) {
        description = unquoteYaml(rawVal.replace(/\s+#.*$/, ""));
      }
    }

    if (!versionName && /^version:\s*(.+)$/.test(line)) {
      const m = line.match(/^version:\s*([^#\n]+)/);
      if (m) {
        const cleaned = unquoteYaml(m[1]);
        const [verPart, buildPart] = cleaned.split("+");
        if (verPart?.trim()) {
          versionName = verPart.trim();
        }
        if (buildPart && /^\d+$/.test(buildPart.trim())) {
          buildNumber = Number.parseInt(buildPart.trim(), 10);
        }
      }
    }
  }

  const envMatch = content.match(
    /^environment:\s*\n((?:[ \t]+.*\n?)*)/m
  );
  if (envMatch) {
    const flutterLine = envMatch[1].match(/^\s+flutter:\s*([^\n#]+)/m);
    if (flutterLine) {
      const semver = flutterLine[1].match(/(\d+\.\d+\.\d+)/);
      if (semver) flutterVersionConstraint = semver[1];
    }
  }

  return {
    isFlutter,
    name,
    description,
    versionName,
    buildNumber,
    flutterVersionConstraint,
  };
}

function parseFlutterVersionFromTooling(files: FlutterProjectFiles): string | undefined {
  if (files.fvmrc) {
    try {
      const parsed = JSON.parse(files.fvmrc) as { flutter?: string };
      const ver = parsed.flutter?.match(/(\d+\.\d+\.\d+)/)?.[1];
      if (ver) return ver;
    } catch {
      const ver = files.fvmrc.match(/(\d+\.\d+\.\d+)/)?.[1];
      if (ver) return ver;
    }
  }

  if (files.fvmConfigJson) {
    try {
      const parsed = JSON.parse(files.fvmConfigJson) as {
        flutterSdkVersion?: string;
      };
      const ver = parsed.flutterSdkVersion?.match(/(\d+\.\d+\.\d+)/)?.[1];
      if (ver) return ver;
    } catch {
      // ignore invalid json
    }
  }

  if (files.toolVersions) {
    const m = files.toolVersions.match(/^flutter\s+(\d+\.\d+\.\d+)/m);
    if (m) return m[1];
  }

  return undefined;
}

function parseAndroidGradle(content: string): string | undefined {
  const withoutComments = content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  const appIdMatches = [
    ...withoutComments.matchAll(
      /\bapplicationId\s*(?:=|\s)\s*["']([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)["']/g
    ),
  ];
  if (appIdMatches.length > 0) {
    return appIdMatches[0][1];
  }

  const nsMatch = withoutComments.match(
    /\bnamespace\s*(?:=|\s)\s*["']([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)["']/
  );
  if (nsMatch) {
    return nsMatch[1];
  }

  return undefined;
}

function parseAndroidManifest(
  manifestXml: string,
  stringsXml?: string
): { packageName?: string; appLabel?: string } {
  const pkgMatch = manifestXml.match(
    /\bpackage\s*=\s*["']([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)["']/
  );

  let appLabel: string | undefined;
  const appTagMatch = manifestXml.match(/<application\b[^>]*>/);
  if (appTagMatch) {
    const labelMatch = appTagMatch[0].match(/android:label\s*=\s*["']([^"']+)["']/);
    if (labelMatch) {
      const rawLabel = labelMatch[1].trim();
      if (rawLabel.startsWith("@string/") && stringsXml) {
        const key = rawLabel.slice("@string/".length);
        const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const strMatch = stringsXml.match(
          new RegExp(`<string\\s+name=["']${escapedKey}["'][^>]*>([^<]+)</string>`)
        );
        if (strMatch?.[1]?.trim()) {
          appLabel = strMatch[1].trim();
        }
      } else if (!rawLabel.startsWith("@") && !rawLabel.includes("${")) {
        appLabel = rawLabel;
      }
    }
  }

  return {
    packageName: pkgMatch?.[1],
    appLabel,
  };
}

function parseIosPbxproj(content: string): {
  bundleId?: string;
  teamId?: string;
} {
  const bundleMatches = [
    ...content.matchAll(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*["']?([^;"'\n]+)["']?;/g),
  ]
    .map((m) => m[1].trim())
    .filter(
      (val) =>
        val.includes(".") &&
        !val.includes("$(") &&
        !val.toLowerCase().endsWith("tests") &&
        !val.toLowerCase().includes(".runnertests")
    );

  // Prefer the shortest root bundle ID (to avoid notification/widget extensions)
  bundleMatches.sort((a, b) => a.length - b.length);
  const bundleId = bundleMatches[0];

  const teamMatches = [
    ...content.matchAll(/DEVELOPMENT_TEAM\s*=\s*["']?([A-Z0-9]{8,12})["']?;/g),
  ];
  const teamId = teamMatches[0]?.[1];

  return { bundleId, teamId };
}

function parseIosInfoPlist(content: string): { displayName?: string } {
  for (const key of ["CFBundleDisplayName", "CFBundleName"]) {
    const m = content.match(
      new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`)
    );
    const val = m?.[1]?.trim();
    if (val && !val.includes("$(")) {
      return { displayName: val };
    }
  }
  return {};
}

function parseGitInfo(
  gitConfig?: string,
  gitHead?: string
): {
  gitProvider?: "gitlab" | "github";
  gitlabHost?: string;
  gitlabProjectId?: string;
  defaultBranch?: string;
  nonGitlabRemote?: string;
} {
  let defaultBranch: string | undefined;
  if (gitHead) {
    const headMatch = gitHead.match(/ref:\s*refs\/heads\/([^\s]+)/);
    if (headMatch) {
      defaultBranch = headMatch[1].trim();
    }
  }

  if (!gitConfig) {
    return { defaultBranch };
  }

  const originSection = gitConfig.match(
    /\[remote\s+"origin"\]([\s\S]*?)(?:\n\[|$)/
  );
  const section = originSection ? originSection[1] : gitConfig;
  const urlMatch = section.match(/^\s*url\s*=\s*(.+)$/m);
  if (!urlMatch) {
    return { defaultBranch };
  }

  const rawUrl = urlMatch[1].trim();
  let host: string | undefined;
  let repoPath: string | undefined;

  // SSH format: git@github.com:owner/repo.git or git@gitlab.com:group/repo.git
  const scpMatch = rawUrl.match(/^[^@]+@([^:/]+):(.+?)(?:\.git)?$/);
  if (scpMatch) {
    host = `https://${scpMatch[1]}`;
    repoPath = scpMatch[2].replace(/^\/+/, "");
  } else {
    try {
      const normalized = rawUrl.replace(/^ssh:\/\//, "https://");
      const parsed = new URL(normalized);
      host = `${parsed.protocol === "http:" ? "http:" : "https:"}//${parsed.hostname}${
        parsed.port && parsed.port !== "22" && parsed.port !== "443" && parsed.port !== "80"
          ? `:${parsed.port}`
          : ""
      }`;
      repoPath = parsed.pathname.replace(/^\/+/, "").replace(/\.git$/, "");
    } catch {
      // ignore unparseable remote URL
    }
  }

  if (host && repoPath) {
    const lowerHost = host.toLowerCase();
    if (lowerHost.includes("github.com")) {
      return {
        gitProvider: "github",
        gitlabHost: host,
        gitlabProjectId: repoPath,
        defaultBranch,
      };
    }
    if (lowerHost.includes("bitbucket.org")) {
      return {
        defaultBranch,
        nonGitlabRemote: `${host}/${repoPath}`,
      };
    }
    return {
      gitProvider: "gitlab",
      gitlabHost: host,
      gitlabProjectId: repoPath,
      defaultBranch,
    };
  }

  return { defaultBranch };
}

function parseAndroidGradleMeta(content: string): {
  applicationId?: string;
  versionName?: string;
  versionCode?: number;
  hasKotlinPlugin: boolean;
  kotlinVersion?: string;
  jdkVersion?: string;
} {
  const withoutComments = content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  const applicationId = parseAndroidGradle(content);
  const verNameMatch = withoutComments.match(
    /\bversionName\s*(?:=|\s)\s*["']([^"']+)["']/
  );
  const verCodeMatch = withoutComments.match(
    /\bversionCode\s*(?:=|\s)\s*(\d+)/
  );
  const hasKotlinPlugin =
    /kotlin\s*\(\s*["']android["']\s*\)|org\.jetbrains\.kotlin\.android|kotlin-android|id\s*\(\s*["']org\.jetbrains\.kotlin/i.test(
      withoutComments
    );
  const kotlinVerMatch = withoutComments.match(
    /kotlin[^"\n]*version\s*["'](\d+\.\d+\.\d+)["']|kotlin_version\s*=\s*["'](\d+\.\d+\.\d+)["']/i
  );
  const jdkMatch = withoutComments.match(
    /JavaVersion\.VERSION_(\d+)|jvmTarget\s*=\s*["'](\d+)["']|jvmToolchain\s*\(\s*(\d+)\s*\)/
  );

  return {
    applicationId,
    versionName: verNameMatch?.[1],
    versionCode: verCodeMatch ? Number.parseInt(verCodeMatch[1], 10) : undefined,
    hasKotlinPlugin,
    kotlinVersion: kotlinVerMatch?.[1] || kotlinVerMatch?.[2],
    jdkVersion: jdkMatch?.[1] || jdkMatch?.[2] || jdkMatch?.[3],
  };
}

function parseSettingsGradleName(content?: string): string | undefined {
  if (!content) return undefined;
  const m = content.match(/rootProject\.name\s*=\s*["']([^"']+)["']/);
  return m?.[1]?.trim();
}

function parseGradleWrapperVersion(content?: string): string | undefined {
  if (!content) return undefined;
  const m = content.match(/gradle-(\d+\.\d+(?:\.\d+)?)-(?:bin|all)\.zip/);
  return m?.[1];
}

export function parseFlutterProjectFiles(
  files: FlutterProjectFiles
): FlutterProjectInspectionResult {
  const detectedFields: string[] = [];
  const warnings: string[] = [];

  const pubspec = files.pubspecYaml
    ? parsePubspec(files.pubspecYaml)
    : { isFlutter: false };

  const isFlutterProject = Boolean(files.pubspecYaml && pubspec.isFlutter);

  const nativeGradleContent =
    files.nativeAppBuildGradleKts || files.nativeAppBuildGradle || "";
  const rootGradleContent =
    files.rootBuildGradleKts || files.rootBuildGradle || "";
  const isNativeAndroid = Boolean(
    !isFlutterProject &&
      (nativeGradleContent ||
        files.nativeAndroidManifestXml ||
        files.settingsGradleKts ||
        files.settingsGradle)
  );

  const nativeAppMeta = nativeGradleContent
    ? parseAndroidGradleMeta(nativeGradleContent)
    : { hasKotlinPlugin: false };
  const rootGradleMeta = rootGradleContent
    ? parseAndroidGradleMeta(rootGradleContent)
    : { hasKotlinPlugin: false };

  let detectedProjectType: "flutter" | "kotlin" | "java" = "flutter";
  if (isFlutterProject) {
    detectedProjectType = "flutter";
  } else if (isNativeAndroid) {
    const usesKotlin =
      Boolean(files.nativeAppBuildGradleKts) ||
      nativeAppMeta.hasKotlinPlugin ||
      rootGradleMeta.hasKotlinPlugin;
    detectedProjectType = usesKotlin ? "kotlin" : "java";
    detectedFields.push(
      usesKotlin ? "Stack: Kotlin Android" : "Stack: Java Android"
    );
  } else if (!files.pubspecYaml) {
    warnings.push(
      "File pubspec.yaml (Flutter) maupun app/build.gradle (Java/Kotlin Android) tidak ditemukan. Pastikan memilih folder root project."
    );
  } else if (!pubspec.isFlutter) {
    warnings.push(
      "pubspec.yaml ditemukan, namun tidak terdeteksi dependensi Flutter SDK."
    );
  }

  const activeManifestXml =
    files.androidManifestXml || files.nativeAndroidManifestXml;
  const activeStringsXml =
    files.androidStringsXml || files.nativeAndroidStringsXml;
  const manifest = activeManifestXml
    ? parseAndroidManifest(activeManifestXml, activeStringsXml)
    : {};
  const plist = files.iosInfoPlist ? parseIosInfoPlist(files.iosInfoPlist) : {};
  const gradleRootName =
    parseSettingsGradleName(files.settingsGradleKts) ||
    parseSettingsGradleName(files.settingsGradle);

  // Display name priority: Android label -> iOS CFBundleDisplayName -> pubspec name -> settings.gradle -> folder name
  const name =
    manifest.appLabel ||
    plist.displayName ||
    (pubspec.name ? humanizeAppName(pubspec.name) : undefined) ||
    (gradleRootName ? humanizeAppName(gradleRootName) : undefined) ||
    (files.folderName ? humanizeAppName(files.folderName) : undefined);
  if (name) detectedFields.push("Nama Aplikasi");

  const description = pubspec.description;
  if (description) detectedFields.push("Deskripsi");

  let flutterVersion: string | undefined;
  if (detectedProjectType === "flutter") {
    flutterVersion =
      parseFlutterVersionFromTooling(files) || pubspec.flutterVersionConstraint;
    if (flutterVersion) detectedFields.push(`Flutter ${flutterVersion}`);
  } else if (detectedProjectType === "kotlin") {
    const kVer = nativeAppMeta.kotlinVersion || rootGradleMeta.kotlinVersion || "2.1.0";
    const jdk = nativeAppMeta.jdkVersion || rootGradleMeta.jdkVersion || "17";
    flutterVersion = `Kotlin ${kVer} · JDK ${jdk}`;
    detectedFields.push(flutterVersion);
  } else {
    const jdk = nativeAppMeta.jdkVersion || rootGradleMeta.jdkVersion || "17";
    const gradleVer = parseGradleWrapperVersion(files.gradleWrapperProperties) || "8.9";
    flutterVersion = `JDK ${jdk} · Gradle ${gradleVer}`;
    detectedFields.push(flutterVersion);
  }

  const androidPackageName =
    (files.androidBuildGradleKts
      ? parseAndroidGradle(files.androidBuildGradleKts)
      : undefined) ||
    (files.androidBuildGradle
      ? parseAndroidGradle(files.androidBuildGradle)
      : undefined) ||
    nativeAppMeta.applicationId ||
    manifest.packageName;
  if (androidPackageName) detectedFields.push("Android Application ID");

  const iosPbx = files.iosPbxproj ? parseIosPbxproj(files.iosPbxproj) : {};
  const iosBundleId = iosPbx.bundleId;
  if (iosBundleId) detectedFields.push("iOS Bundle ID");

  const appleTeamId = iosPbx.teamId;
  if (appleTeamId) detectedFields.push("Apple Team ID");

  const currentVersionName = pubspec.versionName || nativeAppMeta.versionName;
  const lastBuildNumber = pubspec.buildNumber || nativeAppMeta.versionCode;
  if (currentVersionName) {
    detectedFields.push(
      lastBuildNumber
        ? `Versi ${currentVersionName}+${lastBuildNumber}`
        : `Versi ${currentVersionName}`
    );
  }

  const gitInfo = parseGitInfo(files.gitConfig, files.gitHead);
  if (gitInfo.gitlabProjectId) {
    detectedFields.push(
      gitInfo.gitProvider === "github" ? "GitHub Remote" : "GitLab Remote"
    );
  }
  if (gitInfo.defaultBranch) detectedFields.push(`Branch ${gitInfo.defaultBranch}`);
  if (gitInfo.nonGitlabRemote) {
    warnings.push(
      `Remote git mengarah ke ${gitInfo.nonGitlabRemote} (belum didukung otomatis).`
    );
  }

  return {
    folderName: files.folderName,
    isFlutterProject,
    detectedProjectType,
    detectedGitProvider: gitInfo.gitProvider,
    name,
    description,
    flutterVersion,
    androidPackageName,
    iosBundleId,
    appleTeamId,
    currentVersionName,
    lastBuildNumber,
    gitlabHost: gitInfo.gitlabHost,
    gitlabProjectId: gitInfo.gitlabProjectId,
    gitlabDefaultBranch: gitInfo.defaultBranch,
    detectedFields,
    warnings,
  };
}

async function readOptionalFile(filePath: string): Promise<string | undefined> {
  try {
    const stat = await fs.stat(filePath);
    // Avoid reading unexpectedly large files (> 5MB)
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) return undefined;
    return await fs.readFile(filePath, "utf8");
  } catch {
    return undefined;
  }
}

export async function inspectLocalFlutterProject(
  inputPath: string
): Promise<FlutterProjectInspectionResult> {
  const expandedPath = inputPath.trim().startsWith("~/")
    ? path.join(os.homedir(), inputPath.trim().slice(2))
    : inputPath.trim();
  const resolvedPath = path.resolve(expandedPath);

  let stat;
  try {
    stat = await fs.stat(resolvedPath);
  } catch {
    throw new Error(`Folder tidak ditemukan: ${resolvedPath}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Path bukan merupakan folder: ${resolvedPath}`);
  }

  const [
    pubspecYaml,
    fvmrc,
    fvmConfigJson,
    toolVersions,
    androidBuildGradleKts,
    androidBuildGradle,
    androidManifestXml,
    androidStringsXml,
    rootBuildGradleKts,
    rootBuildGradle,
    settingsGradleKts,
    settingsGradle,
    nativeAppBuildGradleKts,
    nativeAppBuildGradle,
    nativeAndroidManifestXml,
    nativeAndroidStringsXml,
    gradleWrapperProperties,
    iosPbxproj,
    iosInfoPlist,
    gitConfig,
    gitHead,
  ] = await Promise.all([
    readOptionalFile(path.join(resolvedPath, "pubspec.yaml")),
    readOptionalFile(path.join(resolvedPath, ".fvmrc")),
    readOptionalFile(path.join(resolvedPath, ".fvm", "fvm_config.json")),
    readOptionalFile(path.join(resolvedPath, ".tool-versions")),
    readOptionalFile(path.join(resolvedPath, "android", "app", "build.gradle.kts")),
    readOptionalFile(path.join(resolvedPath, "android", "app", "build.gradle")),
    readOptionalFile(
      path.join(resolvedPath, "android", "app", "src", "main", "AndroidManifest.xml")
    ),
    readOptionalFile(
      path.join(
        resolvedPath,
        "android",
        "app",
        "src",
        "main",
        "res",
        "values",
        "strings.xml"
      )
    ),
    readOptionalFile(path.join(resolvedPath, "build.gradle.kts")),
    readOptionalFile(path.join(resolvedPath, "build.gradle")),
    readOptionalFile(path.join(resolvedPath, "settings.gradle.kts")),
    readOptionalFile(path.join(resolvedPath, "settings.gradle")),
    readOptionalFile(path.join(resolvedPath, "app", "build.gradle.kts")),
    readOptionalFile(path.join(resolvedPath, "app", "build.gradle")),
    readOptionalFile(
      path.join(resolvedPath, "app", "src", "main", "AndroidManifest.xml")
    ),
    readOptionalFile(
      path.join(
        resolvedPath,
        "app",
        "src",
        "main",
        "res",
        "values",
        "strings.xml"
      )
    ),
    readOptionalFile(
      path.join(resolvedPath, "gradle", "wrapper", "gradle-wrapper.properties")
    ),
    readOptionalFile(
      path.join(resolvedPath, "ios", "Runner.xcodeproj", "project.pbxproj")
    ),
    readOptionalFile(path.join(resolvedPath, "ios", "Runner", "Info.plist")),
    readOptionalFile(path.join(resolvedPath, ".git", "config")),
    readOptionalFile(path.join(resolvedPath, ".git", "HEAD")),
  ]);

  return parseFlutterProjectFiles({
    folderName: path.basename(resolvedPath),
    pubspecYaml,
    fvmrc,
    fvmConfigJson,
    toolVersions,
    androidBuildGradleKts,
    androidBuildGradle,
    androidManifestXml,
    androidStringsXml,
    rootBuildGradleKts,
    rootBuildGradle,
    settingsGradleKts,
    settingsGradle,
    nativeAppBuildGradleKts,
    nativeAppBuildGradle,
    nativeAndroidManifestXml,
    nativeAndroidStringsXml,
    gradleWrapperProperties,
    iosPbxproj,
    iosInfoPlist,
    gitConfig,
    gitHead,
  });
}

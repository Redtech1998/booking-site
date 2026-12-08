const { execFileSync } = require("child_process");
const path = require("path");

/**
 * Clean macOS bundle extended attributes and apply a valid deep ad-hoc signature
 * so macOS does not report "App is damaged" due to broken Info.plist / Sealed Resources bindings
 * left behind when electron-builder skips Apple Developer ID signing.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);

  console.log(`• [afterPack] Cleaning xattrs and deep ad-hoc signing: ${appPath}`);

  // Remove any Finder/resource-fork xattrs before sealing
  execFileSync("xattr", ["-cr", appPath], { stdio: "inherit" });

  // Deep ad-hoc sign with hardened runtime disabled (clean bundle seal + bound Info.plist)
  execFileSync(
    "codesign",
    ["--force", "--deep", "--sign", "-", "--timestamp=none", appPath],
    { stdio: "inherit" }
  );

  // Strictly verify bundle signature & sealed resources before DMG creation
  execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], {
    stdio: "inherit",
  });

  console.log(`✓ [afterPack] Verified clean macOS signature for ${appName}.app`);
};

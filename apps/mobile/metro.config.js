// The app has its own node_modules (its React version must match Expo's, not the website's).
// packages/shared lives outside this folder, so Metro is told to watch it. Its one dependency (zod)
// comes from the app's own node_modules: a cloud build never installs the rest of the repo.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const root = path.resolve(__dirname, "../..");
const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.join(root, "packages/shared")];

// Go straight to the shared source instead of through the node_modules link: on Windows the link says
// "C:\\" while a terminal opened by VS Code says "c:\\", and Metro treats those as different folders.
const shared = path.join(root, "packages/shared/src/index.ts");
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === "@bookit/shared") return { type: "sourceFile", filePath: shared };
  if (name === "zod") return context.resolveRequest({ ...context, originModulePath: path.join(__dirname, "package.json") }, name, platform);
  return context.resolveRequest(context, name, platform);
};

module.exports = config;

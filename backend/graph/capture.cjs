const fs = require("node:fs");
const g = JSON.parse(fs.readFileSync(process.argv[2]));
if (!g.revision || g.status !== "connected")
  throw Error("Needs a connected graph capture");
const html = fs
  .readFileSync("public/index.html", "utf8")
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => "<style>" + fs.readFileSync("public/style.css", "utf8") + "</style>",
  )
  .replace(
    '<script src="app.js"></script>',
    () =>
      "<script>window.__DDOPS_CAPTURE__=" +
      JSON.stringify(g).replaceAll("<", "\\u003c") +
      ";</script><script>" +
      fs
        .readFileSync("public/app.js", "utf8")
        .replaceAll("</script", "<\\/script") +
      "</script>",
  );
fs.writeFileSync(process.argv[3], html);

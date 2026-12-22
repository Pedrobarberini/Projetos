import { copyFile } from "node:fs/promises";

await copyFile(
  new URL("../show.jpg", import.meta.url),
  new URL("../functions/show.jpg", import.meta.url),
);

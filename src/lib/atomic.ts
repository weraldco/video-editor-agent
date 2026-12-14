import { randomBytes } from "node:crypto";
import { copyFile, rename, rm, writeFile } from "node:fs/promises";

const tmpNameFor = (path: string) => `${path}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;

/** Write via a temp file in the same folder, then rename: readers never see a half-written file. */
export async function writeAtomic(path: string, data: string | Buffer): Promise<void> {
  const tmp = tmpNameFor(path);
  try {
    await writeFile(tmp, data);
    await rename(tmp, path);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

/** Move a finished file into place atomically, also across volumes (copy beside the target, then rename). */
export async function moveAtomic(src: string, dest: string): Promise<void> {
  try {
    await rename(src, dest);
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
  }
  const tmp = tmpNameFor(dest);
  try {
    await copyFile(src, tmp);
    await rename(tmp, dest);
    await rm(src, { force: true });
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

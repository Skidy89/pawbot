import { watch } from "node:fs/promises";

const root = `${import.meta.dir}/..`;
const watched =
  /^(?:(?:src|example)[\\/].*\.[cm]?[jt]sx?|bunfig\.toml|tsconfig\.json)$/u;

async function lint(): Promise<void> {
  console.log("[lint] start");
  const child = Bun.spawn(
    [process.execPath, "lint", "--no-script", "--format", "unix"],
    {
      cwd: root,
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  await child.exited;
  console.log("[lint] done");
}

let running = false;
let pending = false;

async function schedule(): Promise<void> {
  pending = true;
  if (running) {
    return;
  }
  running = true;
  while (pending) {
    // eslint-disable-next-line no-await-in-loop
    await Bun.sleep(100);
    // eslint-disable-next-line require-atomic-updates
    pending = false;
    // eslint-disable-next-line no-await-in-loop
    await lint();
  }
  running = false;
}

function onError(error: unknown): void {
  console.error(error);
  process.exit(1);
}

schedule().catch(onError);
for await (const event of watch(root, { recursive: true })) {
  if (event.filename !== null && watched.test(event.filename)) {
    schedule().catch(onError);
  }
}

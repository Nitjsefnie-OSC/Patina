// Installs everything needed to build Patina into .tools. Safe to run again.
import { chmod, exists, mkdir } from "node:fs/promises";
import { join } from "node:path";
import globalJson from "../global.json" with { type: "json" };
import { root, run, tools, windows } from "./tools.ts";

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}

async function installDotnet() {
  const { version } = globalJson.sdk;
  if (await exists(join(tools, "dotnet", "sdk", version))) return console.log(`.NET ${version} is ready.`);
  const name = windows ? "dotnet-install.ps1" : "dotnet-install.sh";
  const script = join(tools, name);
  await Bun.write(script, await download(`https://dot.net/v1/${name}`));
  const target = join(tools, "dotnet");
  await run(
    windows
      ? [
          "powershell",
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          script,
          "-Version",
          version,
          "-InstallDir",
          target,
          "-NoPath",
        ]
      : ["bash", script, "--version", version, "--install-dir", target, "--no-path"],
  );
}

async function installRust() {
  if (!(await exists(join(tools, "cargo", "bin", windows ? "rustup.exe" : "rustup")))) {
    const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
    const system = { darwin: "apple-darwin", linux: "unknown-linux-gnu", win32: "pc-windows-msvc" }[
      process.platform as string
    ];
    if (!system) throw new Error(`Patina can't be built on ${process.platform} yet.`);
    const name = windows ? "rustup-init.exe" : "rustup-init";
    const url = `https://static.rust-lang.org/rustup/dist/${arch}-${system}/${name}`;
    const [file, checksum] = await Promise.all([download(url), download(`${url}.sha256`)]);
    const expected = new TextDecoder().decode(checksum).split(/\s/)[0];
    if (new Bun.CryptoHasher("sha256").update(file).digest("hex") !== expected) throw new Error("rustup is corrupt.");
    const installer = join(tools, name);
    await Bun.write(installer, file);
    await chmod(installer, 0o755);
    await run([installer, "-y", "--no-modify-path", "--default-toolchain", "none", "--profile", "minimal"]);
  }
  await run(["rustup", "toolchain", "install"]); // Reads rust-toolchain.toml.
}

await mkdir(tools, { recursive: true });
await run(["bun", "install", ...(process.env.CI ? ["--frozen-lockfile"] : [])]);
await installDotnet();
await installRust();
await run(["dotnet", "restore", ...(process.env.CI ? ["--locked-mode"] : [])], join(root, "worker"));
console.log('\nReady. Try "bun run test".');

import { describe, expect, it } from "vitest";
import { hydrateEnv, mergePath, parseShellEnv, shellEnvScript, type Exec } from "../src/shell-env";

const block = (name: string, value: string) => `__SW_ENV_${name}_START__\n${value}${value ? "\n" : ""}__SW_ENV_${name}_END__\n`;

describe("parseShellEnv", () => {
  it("reads values between markers and ignores rc-file noise around them", () => {
    const out = `Last login: Thu Oct 30\nNow using node v22.20.0 (npm v10)\n${block("PATH", "/opt/homebrew/bin:/usr/bin")}🦄 welcome\n${block("LANG", "en_GB.UTF-8")}`;
    expect(parseShellEnv(out, ["PATH", "LANG"])).toEqual({ PATH: "/opt/homebrew/bin:/usr/bin", LANG: "en_GB.UTF-8" });
  });

  it("leaves out unset variables and missing or unterminated markers", () => {
    const out = `${block("SSH_AUTH_SOCK", "")}__SW_ENV_LANG_START__\nen_US.UTF-8\n`;
    expect(parseShellEnv(out, ["PATH", "SSH_AUTH_SOCK", "LANG"])).toEqual({});
  });

  it("keeps values with spaces, equals signs and inner newlines", () => {
    const out = block("NODE_EXTRA_CA_CERTS", "/Users/a b/certs=1.pem") + block("PATH", "a\nb");
    expect(parseShellEnv(out, ["NODE_EXTRA_CA_CERTS", "PATH"])).toEqual({ NODE_EXTRA_CA_CERTS: "/Users/a b/certs=1.pem", PATH: "a\nb" });
  });

  it("handles CRLF line endings", () => {
    expect(parseShellEnv("__SW_ENV_PATH_START__\n/usr/bin\r\n__SW_ENV_PATH_END__\r\n", ["PATH"])).toEqual({ PATH: "/usr/bin" });
  });

  it("reads back what the script it generates prints", () => {
    expect(shellEnvScript(["PATH"])).toBe("printf '%s\\n' '__SW_ENV_PATH_START__'; printenv PATH; printf '%s\\n' '__SW_ENV_PATH_END__'");
  });
});

describe("mergePath", () => {
  it("puts the login shell's entries first and drops duplicates and empties", () => {
    expect(mergePath("/opt/homebrew/bin:/usr/bin::/bin", "/usr/bin:/bin:/usr/sbin")).toBe("/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin");
    expect(mergePath(undefined, "/usr/bin")).toBe("/usr/bin");
  });
});

describe("hydrateEnv", () => {
  const launchd = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: "/Users/me" };

  it("uses the login shell and fills in what launchd didn't set", async () => {
    const calls: string[][] = [];
    const exec: Exec = async (file, args) => {
      calls.push([file, args[0]]);
      return `motd\n${block("PATH", "/Users/me/.local/bin:/opt/homebrew/bin:/usr/bin")}${block("HOMEBREW_PREFIX", "/opt/homebrew")}${block("SSH_AUTH_SOCK", "/tmp/agent.sock")}`;
    };
    const { env, source } = await hydrateEnv({ env: { ...launchd, SSH_AUTH_SOCK: "/launchd/sock" }, exec, shell: "/opt/homebrew/bin/fish" });
    expect(source).toBe("login-shell");
    expect(calls).toEqual([["/opt/homebrew/bin/fish", "-ilc"]]);
    expect(env.PATH).toBe("/Users/me/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin");
    expect(env.HOMEBREW_PREFIX).toBe("/opt/homebrew");
    // The inherited value wins for anything but PATH.
    expect(env.SSH_AUTH_SOCK).toBe("/launchd/sock");
    expect(env.LC_CTYPE).toBe("en_US.UTF-8");
  });

  it("falls back to launchctl when the shell fails or times out", async () => {
    const exec: Exec = async (file) => (file === "/bin/launchctl" ? "/usr/local/bin:/usr/bin\n" : null);
    const { env, source } = await hydrateEnv({ env: launchd, exec, shell: "zsh" });
    expect(source).toBe("launchctl");
    expect(env.PATH).toBe("/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin");
  });

  it("keeps the inherited PATH when nothing answers, and a locale that's already set", async () => {
    const { env, source } = await hydrateEnv({ env: { ...launchd, LANG: "de_DE.UTF-8" }, exec: async () => null });
    expect(source).toBe("inherited");
    expect(env.PATH).toBe(launchd.PATH);
    expect(env.LC_CTYPE).toBeUndefined();
  });

  it("runs /bin/zsh when the shell isn't an absolute path", async () => {
    const files: string[] = [];
    await hydrateEnv({ env: launchd, exec: async (f) => (files.push(f), null), shell: "bash" });
    expect(files[0]).toBe("/bin/zsh");
  });
});

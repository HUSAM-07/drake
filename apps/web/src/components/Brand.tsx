// Service and model-vendor marks for the Delegate board. Paths come from simple-icons (brand-paths.ts);
// Slack and Figma are drawn in their real multicolour, and marks that are black in the brand use
// currentColor so they stay visible in dark mode.
import { modelVendor } from "@shipwith/core";
import { BRAND_PATHS } from "./brand-paths";

const MONO = new Set(["github", "notion", "vercel", "openai"]);

// Slack's mark is four two-piece arms; split simple-icons' single path into them to colour each.
const SLACK_ARMS = ["#E01E5A", "#36C5F0", "#2EB67D", "#ECB22E"];

function Svg({ size, children, label }: { size: number; children: React.ReactNode; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden={!label} aria-label={label} role={label ? "img" : undefined} className="shrink-0">
      {children}
    </svg>
  );
}

export function ServiceIcon({ name, size = 15 }: { name: string; size?: number }) {
  if (name === "slack") {
    const parts = BRAND_PATHS.slack.path.split(/(?=M)/);
    return (
      <Svg size={size} label="Slack">
        {SLACK_ARMS.map((fill, i) => (
          <path key={fill} fill={fill} d={parts.slice(i * 2, i * 2 + 2).join("")} />
        ))}
      </Svg>
    );
  }
  if (name === "figma") {
    return (
      <Svg size={size} label="Figma">
        <path fill="#F24E1E" d="M8 0h4v8H8a4 4 0 0 1 0-8z" />
        <path fill="#FF7262" d="M12 0h4a4 4 0 0 1 0 8h-4z" />
        <path fill="#A259FF" d="M8 8h4v8H8a4 4 0 0 1 0-8z" />
        <circle fill="#1ABCFE" cx="16" cy="12" r="4" />
        <path fill="#0ACF83" d="M8 16h4v4a4 4 0 1 1-4-4z" />
      </Svg>
    );
  }
  if (name === "stripe") {
    return (
      <Svg size={size} label="Stripe">
        <rect width="24" height="24" rx="6" fill="#635BFF" />
        <g transform="translate(5 5) scale(0.583)">
          <path fill="#fff" d={BRAND_PATHS.stripe.path} />
        </g>
      </Svg>
    );
  }
  const mark = BRAND_PATHS[name];
  if (!mark) return null;
  return (
    <Svg size={size} label={name}>
      <path fill={MONO.has(name) ? "currentColor" : mark.hex} d={mark.path} />
    </Svg>
  );
}

/** Gemini-style four-point star; also the Delegate header mark. */
export function Sparkle({ size = 16, id = "spark" }: { size?: number; id?: string }) {
  return (
    <Svg size={size}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5b8def" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M12 1c.6 5.9 5.1 10.4 11 11-5.9.6-10.4 5.1-11 11-.6-5.9-5.1-10.4-11-11C6.9 11.4 11.4 6.9 12 1z" />
    </Svg>
  );
}

/** The agent's avatar on the board: its model vendor's mark on a tile, or its emoji. */
export function ModelMark({ model, emoji, size = 40 }: { model: string | null | undefined; emoji: string; size?: number }) {
  const vendor = modelVendor(model);
  const inner = size * 0.52;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[11px] bg-[var(--bd-card)] text-foreground shadow-[0_0_0_1px_var(--bd-line),0_1px_2px_rgb(0_0_0/0.06)] dark:bg-transparent dark:shadow-none"
      style={{ width: size, height: size }}
    >
      {vendor === "anthropic" ? (
        <Svg size={inner}>
          <path fill={BRAND_PATHS.claude.hex} d={BRAND_PATHS.claude.path} />
        </Svg>
      ) : vendor === "openai" ? (
        <ServiceIcon name="openai" size={inner} />
      ) : vendor === "google" ? (
        <Sparkle size={inner} id={`gem-${size}`} />
      ) : (
        <span style={{ fontSize: size * 0.5 }}>{emoji}</span>
      )}
    </span>
  );
}

// Sign-in and integration marks (simple-icons, CC0, and Google's and Apple's own marks).
export function SlackIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zm10.122 2.521a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.268 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zm-2.523 10.122a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.268a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
    </svg>
  );
}

export function AppleLogo({ size = 19, className = "-mt-[3px]" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function GoogleLogo({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className={className}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function GithubIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

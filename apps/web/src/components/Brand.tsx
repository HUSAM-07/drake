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
      className="flex shrink-0 items-center justify-center rounded-[11px] bg-[var(--bd-card)] text-text shadow-[0_0_0_1px_var(--bd-line),0_1px_2px_rgb(0_0_0/0.06)] dark:bg-transparent dark:shadow-none"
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

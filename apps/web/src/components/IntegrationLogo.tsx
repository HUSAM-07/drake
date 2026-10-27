// Third-party marks for integrations and connectors, from svgl.app and thesvg.org, kept as the
// brands publish them (never recoloured). Files live in assets/integrations; marks with a light
// and a dark version swap with the theme.
import { cn } from "@/lib/utils";
import anthropicDark from "@/assets/integrations/anthropic_dark.svg";
import anthropicLight from "@/assets/integrations/anthropic_light.svg";
import claude from "@/assets/integrations/claude.svg";
import cloudflare from "@/assets/integrations/cloudflare.svg";
import gemini from "@/assets/integrations/gemini.svg";
import githubDark from "@/assets/integrations/github_dark.svg";
import githubLight from "@/assets/integrations/github_light.svg";
import gmail from "@/assets/integrations/gmail.svg";
import googleDocs from "@/assets/integrations/google-docs.svg";
import googleDrive from "@/assets/integrations/google-drive.svg";
import google from "@/assets/integrations/google.svg";
import openaiDark from "@/assets/integrations/openai_dark.svg";
import openaiLight from "@/assets/integrations/openai_light.svg";
import openrouterDark from "@/assets/integrations/openrouter_dark.svg";
import openrouterLight from "@/assets/integrations/openrouter_light.svg";
import slack from "@/assets/integrations/slack.svg";
import supabase from "@/assets/integrations/supabase.svg";
import telegram from "@/assets/integrations/telegram.svg";
import vercelDark from "@/assets/integrations/vercel_dark.svg";
import vercelLight from "@/assets/integrations/vercel_light.svg";
import xaiDark from "@/assets/integrations/xai_dark.svg";
import xaiLight from "@/assets/integrations/xai_light.svg";

const LOGOS = {
  openrouter: { label: "OpenRouter", light: openrouterLight, dark: openrouterDark },
  google: { label: "Google", light: google },
  gmail: { label: "Gmail", light: gmail },
  "google-drive": { label: "Google Drive", light: googleDrive },
  "google-docs": { label: "Google Docs", light: googleDocs },
  supabase: { label: "Supabase", light: supabase },
  github: { label: "GitHub", light: githubLight, dark: githubDark },
  cloudflare: { label: "Cloudflare", light: cloudflare },
  vercel: { label: "Vercel", light: vercelLight, dark: vercelDark },
  telegram: { label: "Telegram", light: telegram },
  slack: { label: "Slack", light: slack },
  claude: { label: "Claude", light: claude },
  openai: { label: "OpenAI", light: openaiLight, dark: openaiDark },
  gemini: { label: "Gemini", light: gemini },
  anthropic: { label: "Anthropic", light: anthropicLight, dark: anthropicDark },
  xai: { label: "xAI", light: xaiLight, dark: xaiDark },
} satisfies Record<string, { label: string; light: string; dark?: string }>;

export type Integration = keyof typeof LOGOS;

export function IntegrationLogo({ name, size = 20, className, title }: { name: Integration; size?: number; className?: string; title?: string }) {
  const logo: { label: string; light: string; dark?: string } = LOGOS[name];
  const img = (src: string, extra?: string) => <img src={src} alt={title ?? ""} width={size} height={size} draggable={false} className={cn("shrink-0 object-contain", extra, className)} style={{ width: size, height: size }} />;
  if (!logo.dark) return img(logo.light);
  return (
    <>
      {img(logo.light, "dark:hidden")}
      {img(logo.dark, "hidden dark:block")}
    </>
  );
}

/** The mark on a tile, as integration cards show it. */
export function IntegrationTile({ name, size = 40, className }: { name: Integration; size?: number; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-xl bg-background ring-1 ring-border", className)} style={{ width: size, height: size }}>
      <IntegrationLogo name={name} size={Math.round(size * 0.5)} />
    </span>
  );
}

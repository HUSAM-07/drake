-- Agent profile from the bot editor: character avatar, label, language, notifications, voice,
-- and how much the agent may do without asking.

-- JSON: { shape, face } (colour stays in bots.color)
ALTER TABLE bots ADD COLUMN avatar TEXT;
ALTER TABLE bots ADD COLUMN label TEXT NOT NULL DEFAULT '';
-- "auto" or a BCP 47 tag ("en-GB", "ar"): voice input and the reply language.
ALTER TABLE bots ADD COLUMN language TEXT NOT NULL DEFAULT 'auto';
-- Notify when this agent finishes background work (failures and approvals always notify).
ALTER TABLE bots ADD COLUMN notify INTEGER NOT NULL DEFAULT 1;
-- JSON: { name, rate } for read-aloud.
ALTER TABLE bots ADD COLUMN voice TEXT;
-- auto | manual | plan | bypass
ALTER TABLE bots ADD COLUMN permission TEXT NOT NULL DEFAULT 'auto';

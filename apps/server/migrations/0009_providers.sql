-- Model providers: a bot's model can be served by OpenRouter (the default, NULL here) or directly
-- by Anthropic, OpenAI, xAI or the account's LiteLLM proxy, each on the account's own key (the
-- "llm:<provider>" connectors). The model id is that provider's own.
ALTER TABLE bots ADD COLUMN provider TEXT;
ALTER TABLE projects ADD COLUMN default_provider TEXT;

# SQLite for a standalone self-hosted library

RecipeRepo runs as one private-network installation with one shared recipe library, so it uses an embedded SQLite database per environment instead of Supabase/PostgreSQL and household-level isolation. Recipe reads remain available without a login, while local username/password-or-PIN accounts gate mutations; credentials are hashed, sessions are stored locally, and password resets are performed by an administrator on the server.

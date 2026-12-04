-- Vibe Hai schema. Safe to run any number of times.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS playlists (
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, cover TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS playlist_tracks (
  id SERIAL PRIMARY KEY, playlist_id INT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL, title TEXT NOT NULL, artist TEXT, thumb TEXT, duration INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS likes (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, video_id TEXT NOT NULL,
  title TEXT NOT NULL, artist TEXT, thumb TEXT, duration INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (user_id, video_id));
CREATE TABLE IF NOT EXISTS queue (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, items JSONB NOT NULL DEFAULT '[]', idx INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS history (
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL, title TEXT, artist TEXT, seconds INT DEFAULT 0, played_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS history_user_idx ON history(user_id, played_at);
CREATE INDEX IF NOT EXISTS playlists_user_idx ON playlists(user_id);
CREATE INDEX IF NOT EXISTS playlist_tracks_list_idx ON playlist_tracks(playlist_id);
CREATE INDEX IF NOT EXISTS likes_user_idx ON likes(user_id, created_at);

ALTER TABLE playlist_tracks ADD COLUMN IF NOT EXISTS added_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE queue ADD COLUMN IF NOT EXISTS pos INT DEFAULT 0;

-- lyrics found once are kept for every user (lyrics are public data); synced ones for 30 days, text-only for 1 day
CREATE TABLE IF NOT EXISTS lyrics_cache (
  key TEXT PRIMARY KEY, data JSONB NOT NULL, synced BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMPTZ DEFAULT now());

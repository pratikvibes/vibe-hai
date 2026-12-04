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
-- song order inside a playlist (NULL = newly added, goes last)
ALTER TABLE playlist_tracks ADD COLUMN IF NOT EXISTS pos INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE queue ADD COLUMN IF NOT EXISTS pos INT DEFAULT 0;

-- lyrics found once are kept for every user (lyrics are public data); synced ones for 30 days, text-only for 1 day
CREATE TABLE IF NOT EXISTS lyrics_cache (
  key TEXT PRIMARY KEY, data JSONB NOT NULL, synced BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMPTZ DEFAULT now());

-- listening events + song graph for the automatic queue (see lib/graph.ts, lib/rank.ts, app/api/event)
CREATE TABLE IF NOT EXISTS songs (
  video_id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT, thumb TEXT, duration INT DEFAULT 0,
  plays INT NOT NULL DEFAULT 0, finishes INT NOT NULL DEFAULT 0, skips INT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS songs_artist_idx ON songs(lower(artist));
CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, video_id TEXT NOT NULL,
  kind TEXT NOT NULL, seconds INT DEFAULT 0, prev_id TEXT, auto BOOLEAN DEFAULT false, query TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS events_user_idx ON events(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS song_links (
  a TEXT NOT NULL, b TEXT NOT NULL, w REAL NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (a, b));
CREATE INDEX IF NOT EXISTS playlist_tracks_video_idx ON playlist_tracks(video_id);
CREATE INDEX IF NOT EXISTS likes_video_idx ON likes(video_id);

-- social: public/private playlists with share links, collaborators, saved playlists, followers
ALTER TABLE playlists ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE playlists ADD COLUMN IF NOT EXISTS slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS playlists_slug_idx ON playlists(slug) WHERE slug IS NOT NULL;
CREATE TABLE IF NOT EXISTS playlist_collabs (
  playlist_id INT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (playlist_id, user_id));
CREATE INDEX IF NOT EXISTS playlist_collabs_user_idx ON playlist_collabs(user_id);
CREATE TABLE IF NOT EXISTS playlist_saves (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, playlist_id INT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (user_id, playlist_id));
CREATE TABLE IF NOT EXISTS follows (
  follower_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, following_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (follower_id, following_id));
CREATE INDEX IF NOT EXISTS follows_following_idx ON follows(following_id);
CREATE INDEX IF NOT EXISTS users_username_lower_idx ON users(lower(username));

-- activity feed (bell): kept for 30 days
CREATE TABLE IF NOT EXISTS activity (
  id BIGSERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, actor_id INT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL, playlist_id INT, playlist_name TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS activity_user_idx ON activity(user_id, created_at DESC);
ALTER TABLE users ADD COLUMN IF NOT EXISTS activity_seen TIMESTAMPTZ DEFAULT now();

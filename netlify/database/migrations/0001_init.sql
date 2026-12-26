CREATE TABLE users (
  pid TEXT PRIMARY KEY,
  tg BIGINT NOT NULL UNIQUE,
  wins INTEGER NOT NULL DEFAULT 0,
  data JSONB NOT NULL
);
CREATE INDEX users_wins ON users (wins DESC) WHERE wins > 0;

CREATE TABLE stakes (
  round TEXT NOT NULL,
  pid TEXT NOT NULL REFERENCES users (pid),
  amount INTEGER NOT NULL
);
CREATE INDEX stakes_round ON stakes (round);

CREATE TABLE rounds (
  id TEXT PRIMARY KEY,
  room TEXT NOT NULL,
  at BIGINT NOT NULL,
  winner TEXT NOT NULL,
  data JSONB NOT NULL
);
CREATE INDEX rounds_room ON rounds (room, at DESC);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  pid TEXT NOT NULL REFERENCES users (pid),
  tg BIGINT NOT NULL,
  item TEXT NOT NULL,
  stars INTEGER NOT NULL,
  status TEXT NOT NULL,
  charge TEXT UNIQUE
);

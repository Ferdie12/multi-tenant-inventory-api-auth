# Keep the active session generation in PostgreSQL

Each Tenant Membership stores the latest accepted access-token generation. A successful login
atomically advances it, so earlier signed tokens stop authorizing requests. PostgreSQL remains
the source of truth because authentication already loads membership on every request; using Redis
would add a second lookup and make session validity depend on cache persistence or eviction.

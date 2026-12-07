# AI limits and generation leases live in the database

Serverless instances share no memory, so every limit on paid AI is held in PostgreSQL: per-Learner and global daily call caps, a global daily estimated-spend cap, an emergency pause, and concurrency slots. Each provider call, including the repair call, is reserved atomically before it is sent. A first open of a Skill or Boss Quest takes a lease keyed by that content, so simultaneous requests on any instance make one provider call.

## Consequences

- Global counters and leases are in tables the app role cannot touch; it uses `SECURITY DEFINER` functions.
- Leases expire, so a function that was cut off cannot hold a slot forever.
- A request that finds the lease taken waits a bounded time for the content and never calls the provider itself.
- Spend is an estimate from reported tokens. With a budget set and no price for the model, AI is unavailable. A spend limit in the provider's console is still required.
- Unique constraints remain the final backstop against duplicate content or Completions.
- Rejected: Redis or a queue, which add a service and a secret for limits PostgreSQL can enforce.

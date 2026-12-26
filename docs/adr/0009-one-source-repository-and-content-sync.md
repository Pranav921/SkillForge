# One source repository, published by content sync

SkillForge is developed in one private repository and published to the public GitHub repository by copying files, never by pushing history.

**Why.** The public repository was first made as a sanitized copy. Afterwards, 25 commits of new work (PostgreSQL, Supabase Auth, AI usage controls, the landing page, the demo, CI) were made directly in it, so the two copies drifted apart. The private repository's history holds planning notes and personal details, so it can never be pushed, even in part.

## Decisions

- **The private repository is the single source** for the application and its planning records. The public commits were replayed into it as patches, keeping their authors and dates. After the replay every public file is byte-identical in both repositories.
- **Publication is a content sync.**
  - A tool copies the files at one source commit into the public working tree, on a new branch.
  - It commits there with the owner's GitHub noreply identity and a `Synced-From:` trailer naming the source commit.
  - It never pushes. Pushing and deploying stay the owner's decision.
- **Every tracked file is classified,** in one rules file, as public or private. A file that matches neither stops the sync. A new top-level path therefore needs a decision: it is never published by default, and never silently left behind.
- **The sync refuses to overwrite work made in the public copy.**
  - If a public file differs from what the last sync wrote, the sync stops and lists the files, so they can be imported here first.
  - The files it copies are scanned for secrets, personal data and links to private paths. The scan reports only file names, line numbers and rule ids.

## Considered and rejected

- **Making the public repository the source,** with private files kept beside it, untracked or excluded. That relies on ignore rules to keep private files out of a public history, and it separates the planning records from the code they describe.
- **Pushing a filtered history** (`git filter-repo` or a subtree split). Private details can survive in commit messages, author emails and old blobs, and the filter would have to be re-checked on every release.

## Consequences

- The public history is a series of sync commits. It does not mirror the private history commit by commit.
- A change made directly on GitHub has to be imported back before the next sync. The tool detects this, so the change is never lost.

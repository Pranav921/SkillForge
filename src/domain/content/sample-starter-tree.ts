import type { Question, StarterTreeFile } from "./schemas";

// "Sample: Git Basics": the small Starter Tree used by M1 and M2 and kept for
// tests afterwards. It follows every production rule (see validation.ts).
// All questions target current Git (2.x).

/** File-level metadata. The Starter Tree file schema itself carries no metadata. */
export const sampleGitBasicsMeta = {
  title: "Sample: Git Basics",
  level: "Beginner",
} as const;

/** [text, Rationale, correct?] */
type Opt = [string, string, true?];

function q(id: string, text: string, opts: Opt[]): Question {
  return {
    id,
    text,
    options: opts.map(([t, rationale, correct], i) => ({
      id: `${id}-o${i + 1}`,
      text: t,
      correct: correct === true,
      rationale,
    })),
  };
}

export const sampleGitBasics: StarterTreeFile = {
  outline: {
    skills: [
      {
        id: "repo-basics",
        name: "Repository Basics",
        description:
          "Understand what a Git repository is and how to create or copy one.",
        learningObjectives: [
          "Explain what a repository and the working tree are",
          "Create a repository with `git init` or copy one with `git clone`",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: [],
      },
      {
        id: "git-config",
        name: "Configuring Git",
        description: "Tell Git who you are and understand configuration levels.",
        learningObjectives: [
          "Set your name and email with `git config`",
          "Explain system, global and local configuration",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: [],
      },
      {
        id: "staging-commits",
        name: "Staging and Committing",
        description: "Save snapshots of your work with git add and git commit.",
        learningObjectives: [
          "Stage chosen files with `git add`",
          "Record a commit with a clear message",
        ],
        tier: 1,
        questType: "practical",
        prerequisites: ["repo-basics"],
      },
      {
        id: "status-diff",
        name: "Checking Status and Changes",
        description: "Inspect what has changed with git status and git diff.",
        learningObjectives: [
          "Read `git status` output",
          "Choose between `git diff` and `git diff --staged`",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["staging-commits"],
      },
      {
        id: "viewing-history",
        name: "Viewing History",
        description: "Browse past commits with git log and git show.",
        learningObjectives: [
          "List commits with `git log` and its options",
          "Inspect one commit with `git show`",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["staging-commits"],
      },
      {
        id: "ignoring-files",
        name: "Ignoring Files",
        description: "Keep unwanted files out of Git with a .gitignore file.",
        learningObjectives: [
          "Write ignore patterns",
          "Explain why tracked files are not affected by new patterns",
        ],
        tier: 2,
        questType: "practical",
        prerequisites: ["repo-basics"],
      },
      {
        id: "branching",
        name: "Branching",
        description: "Create branches and move between them.",
        learningObjectives: [
          "Explain that a branch is a movable pointer",
          "Create and switch branches with `git switch`",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["staging-commits"],
      },
      {
        id: "merging",
        name: "Merging Branches",
        description: "Combine branches and resolve conflicts.",
        learningObjectives: [
          "Merge one branch into another",
          "Resolve a merge conflict",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["branching", "viewing-history"],
      },
      {
        id: "remotes",
        name: "Working with Remotes",
        description: "Share work using fetch, pull and push.",
        learningObjectives: [
          "Explain what a remote and `origin` are",
          "Choose between `fetch`, `pull` and `push`",
        ],
        tier: 3,
        questType: "knowledge",
        prerequisites: ["branching", "git-config"],
      },
      {
        id: "undoing-changes",
        name: "Undoing Changes",
        description: "Safely undo mistakes with restore and revert.",
        learningObjectives: [
          "Discard or unstage changes with `git restore`",
          "Undo a shared commit with `git revert`",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["status-diff", "viewing-history"],
      },
    ],
    bossQuests: [
      {
        name: "The Repository Keeper",
        description:
          "Prove you can use the whole everyday Git workflow, from first commit to safe sharing.",
      },
    ],
  },

  skills: {
    "repo-basics": {
      lesson: {
        body: `A Git repository is a project folder whose history Git tracks. Git keeps that history in a hidden folder named \`.git\` at the top of the project. The files you see and edit are called the working tree, while the \`.git\` folder holds every saved version of them.

You get a repository in one of two ways. Running \`git init\` inside a folder turns it into a new, empty repository. Running \`git clone\` followed by a repository address copies an existing repository, including its full history, into a new folder on your computer.

Deleting the \`.git\` folder does not delete your project files, but it does erase the history, because the history lives inside \`.git\`. Since every clone carries the whole history, most Git operations work without a network connection.

Worked example: you start a project called notes.

1. Create a folder with \`mkdir notes\`.
2. Move into it with \`cd notes\`.
3. Run \`git init\`.
4. Git replies that it initialized an empty repository, and a hidden \`.git\` folder now exists.

From this point Git can track changes to files inside notes. The next skill shows how to save those changes as commits.`,
        learningObjectives: [
          "Explain what a repository and the working tree are",
          "Create a repository with `git init` or copy one with `git clone`",
        ],
        searchPhrases: [
          "what is a git repository",
          "git init vs git clone",
          "what is the .git folder",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("repo-basics-q1", "Which command turns an existing empty folder into a new Git repository?", [
            ["`git clone`", "Cloning copies an existing repository; it does not initialize the folder you are standing in."],
            ["`git init`", "This creates the hidden .git folder and an empty history in the current folder.", true],
            ["`git start`", "Git has no command with this name."],
            ["`git new`", "Git has no command with this name."],
          ]),
          q("repo-basics-q2", "Where does Git store a repository's history?", [
            ["In a file named `history.txt` in every folder", "Git does not keep its history in visible text files like this."],
            ["Only inside the files you edit", "Your edited files hold current content, not the list of past versions."],
            ["In the hidden `.git` folder at the top of the project", "All commits and related data live in this hidden folder.", true],
            ["On a central Git server that every repository must use", "Repositories are complete on your machine and need no server to hold their history."],
          ]),
          q("repo-basics-q3", "What does `git clone` do?", [
            ["Creates an empty repository with no history", "An empty repository with no history is what you get from initializing a folder, not from cloning."],
            ["Copies only the newest files, never any history", "A normal clone brings the history along with the files."],
            ["Deletes the original repository after copying it", "Cloning never changes or removes the source repository."],
            ["Copies an existing repository, including its history, into a new folder", "The new folder becomes a full repository with every past commit.", true],
          ]),
          q("repo-basics-q4", "What is the working tree?", [
            ["The project files you see and edit in the folder", "These are the ordinary files, as opposed to the data stored in the hidden folder.", true],
            ["The hidden folder that stores every commit", "That hidden folder is where history is stored, which is a different thing."],
            ["A list of every branch in the repository", "Branches are pointers kept inside Git's data, not the files you edit."],
            ["The set of files already staged for the next commit", "Staged files are held in the staging area, which is separate."],
          ]),
          q("repo-basics-q5", "What happens if you delete the `.git` folder of a project?", [
            ["Git rebuilds the full history from your files", "The files hold only their current content, so past versions cannot be rebuilt."],
            ["Your files stay, but the project loses its history", "The history lived in that folder, while the working files are separate.", true],
            ["All your project files are deleted too", "Only the hidden folder is removed; the other files remain."],
            ["Nothing changes because the history is stored elsewhere", "The history is stored in that folder, so removing it has a big effect."],
          ]),
        ],
      },
    },

    "git-config": {
      lesson: {
        body: `Git records an author name and email in every commit, so it needs to know who you are. You provide these details with the \`git config\` command.

Settings live at three levels. The system level applies to every user on the machine. The global level applies to all your repositories and is stored in your home folder. The local level applies to a single repository and is stored inside its \`.git\` folder. More specific levels override broader ones, so a local setting beats a global one, and a global setting beats a system one.

Most people set their name and email once using the \`--global\` flag. The command \`git config --list\` prints the values Git currently sees, and \`git config user.name\` prints a single value. Changing your configuration does not rewrite old commits; it only affects commits you make afterward.

Worked example:

1. Run \`git config --global user.name "Ada Lovelace"\`.
2. Run \`git config --global user.email "ada@example.com"\`.
3. Run \`git config user.name\`, which prints Ada Lovelace.
4. Inside one work repository, run \`git config user.email "ada@work.example"\` so only that repository uses the work address.

Your later commits now carry the right identity.`,
        learningObjectives: [
          "Set your name and email with `git config`",
          "Explain system, global and local configuration",
        ],
        searchPhrases: [
          "git config user.name and user.email",
          "git config global vs local",
          "git config list",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("git-config-q1", "Which command sets your commit author name for all of your repositories?", [
            ['`git config --local user.name "Your Name"`', "The local level only affects the one repository you are inside."],
            ['`git name --global "Your Name"`', "Git has no command with this name."],
            ['`git config --global user.name "Your Name"`', "The global level covers every repository for your user account.", true],
            ['`git config --global name "Your Name"`', "The setting key for the author name is not a bare word like this one."],
          ]),
          q("git-config-q2", "The same setting exists at the global and local levels. Which value does Git use inside that repository?", [
            ["The global value, because it was created first", "Creation order does not decide which value wins."],
            ["The local value, because more specific levels override broader ones", "The repository's own setting takes priority.", true],
            ["The system value, because it applies to everyone", "The system level is the broadest, so it is overridden by narrower levels."],
            ["Neither; Git refuses to run until one is deleted", "Having a setting at several levels is normal and causes no error."],
          ]),
          q("git-config-q3", "What does `git config --list` do?", [
            ["Shows the configuration values Git currently sees", "It prints the settings in effect from the different levels.", true],
            ["Lists every commit in the repository", "Commits are listed by the history commands, not by configuration commands."],
            ["Lists every file Git is tracking", "Configuration commands do not report on tracked files."],
            ["Lists every branch in the repository", "Branch names are not configuration output."],
          ]),
          q("git-config-q4", "You change `user.email` today. What happens to the commits you made last week?", [
            ["They are rewritten to the new email automatically", "Commits are immutable records; a settings change cannot edit them."],
            ["Git blocks the change while any commits exist", "Settings can be changed at any time."],
            ["They are deleted and must be made again", "Nothing is removed when a setting changes."],
            ["They keep their original author email", "The identity is stored inside each commit when it is created.", true],
          ]),
          q("git-config-q5", "Where is the global Git configuration stored?", [
            ["Inside the `.git` folder of each repository", "That location holds the local level, which covers just one repository."],
            ["In a file in your user home folder", "This file applies to all repositories for your user account.", true],
            ["On the remote server you push to", "Configuration is a local matter and is not uploaded when you push."],
            ["In a folder shared by all users of the machine", "That describes the system level rather than the per-user level."],
          ]),
        ],
      },
    },

    "staging-commits": {
      lesson: {
        body: `Git saves your work in two steps. First you stage changes with \`git add\`, which selects what goes into the next snapshot. The staging area, also called the index, is the waiting room for those changes. Then \`git commit\` records a snapshot of everything staged, together with a message you write.

Staging lets you build focused commits. You can change three files but commit only two of them. The command \`git add\` followed by a file name stages one file, and \`git add .\` stages everything under the current folder. The command \`git commit -m\` followed by a quoted message commits with the message inline.

A good message is short and says what changed, such as "Add login form". Each commit receives a unique id, a long hexadecimal hash. Edits made after staging are not part of the commit unless you stage the file again.

Worked example:

1. Create a file with \`echo hello > a.txt\`.
2. Run \`git add a.txt\`.
3. Run \`git commit -m "Add a.txt"\`.
4. Git reports one file changed.

If you now edit \`a.txt\` again, that new edit is an unstaged change waiting for its own commit.`,
        learningObjectives: [
          "Stage chosen files with `git add`",
          "Record a commit with a clear message",
        ],
        searchPhrases: [
          "git add and git commit explained",
          "what is the git staging area",
          "how to write a good commit message",
        ],
      },
      quest: {
        type: "practical",
        task: "In a new empty folder, run git init and create two text files named one.txt and two.txt. Stage and commit only one.txt with a clear message, then commit two.txt as a separate second commit. Write down the commands you used and what the history shows afterwards.",
      },
    },

    "status-diff": {
      lesson: {
        body: `Before you commit, you should check what Git sees. The command \`git status\` summarizes the state of your files. It lists untracked files, which Git has never been told to track, then modified files that are not yet staged, and then changes that are staged for the next commit.

The command \`git diff\` shows line-by-line changes. Used alone, it compares your working tree with the staging area, so it shows edits you have not staged yet. The command \`git diff --staged\`, which is also spelled \`git diff --cached\`, compares the staging area with the last commit, so it shows exactly what the next commit will contain.

A file can appear in both groups. If you stage a file and then edit it again, \`git status\` lists it as staged and also as modified, because the second edit is not staged.

Worked example:

1. Edit \`a.txt\` and run \`git status\`, which lists \`a.txt\` as modified.
2. Run \`git diff\` to see the changed lines.
3. Run \`git add a.txt\`.
4. Run \`git diff --staged\` to review what will be committed.

Making this a habit helps you avoid committing the wrong changes.`,
        learningObjectives: [
          "Read `git status` output",
          "Choose between `git diff` and `git diff --staged`",
        ],
        searchPhrases: [
          "git status explained",
          "git diff vs git diff staged",
          "untracked files in git",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("status-diff-q1", "Which command summarizes which files are modified, staged or untracked?", [
            ["`git log`", "This lists past commits rather than the state of your files."],
            ["`git status`", "It groups your files by their current state.", true],
            ["`git show`", "This displays the details of a single commit."],
            ["`git diff`", "This prints changed lines and does not list untracked files."],
          ]),
          q("status-diff-q2", "You edited a tracked file but have not staged it. Which command shows the changed lines?", [
            ["`git status -s`", "The short summary lists file names with state letters but no changed lines."],
            ["`git log`", "This lists commits that already exist, not your current edits."],
            ["`git diff`", "With no options it compares your working files with the staging area.", true],
            ["`git diff --staged`", "This shows only changes already staged, and this edit is not staged."],
          ]),
          q("status-diff-q3", "Which command shows the changes that are staged for the next commit?", [
            ["`git diff`", "With no options it shows only changes that are not staged."],
            ["`git log --staged`", "That option does not exist for the history command."],
            ["`git staged`", "Git has no command with this name."],
            ["`git diff --staged`", "It compares the staging area with the last commit.", true],
          ]),
          q("status-diff-q4", "In `git status` output, what does \"Untracked files\" mean?", [
            ["Files that were deleted from the repository", "Deleted files are reported separately from this group."],
            ["Files that are staged and ready to commit", "Staged files are listed in their own group."],
            ["Files in the working tree that Git has not been told to track", "Git sees them but has never recorded them.", true],
            ["Files that Git will ignore forever", "Ignoring is configured with a separate ignore file."],
          ]),
          q("status-diff-q5", "You run `git add a.txt` and then edit `a.txt` again. What does `git status` show?", [
            ["`a.txt` appears only as staged, including the new edit", "The staged snapshot was taken before the second edit."],
            ["`a.txt` appears as untracked", "The file is already known to Git, so it is not untracked."],
            ["`a.txt` disappears from the output", "A file with differences from the last commit is always reported."],
            ["`a.txt` appears as both staged and modified", "The earlier edit is staged and the newer edit is not.", true],
          ]),
        ],
      },
    },

    "viewing-history": {
      lesson: {
        body: `Every commit you make becomes part of the project history, and Git lets you browse it. The command \`git log\` lists commits, with the newest first by default. Each entry shows the commit hash, the author, the date and the message.

The full output is long, so options help. Adding \`--oneline\` prints one short line per commit. Adding \`-n 3\` limits the list to three commits. Adding \`--graph\` draws the branch structure as text, and options can be combined, as in \`git log --oneline --graph\`.

To look at one commit in detail, use \`git show\` followed by a commit id. It prints the message and the changes that commit introduced.

\`HEAD\` is a name for the commit you currently have checked out, normally reached through your current branch. You can refer to relative commits too: \`HEAD~1\` means the parent of the current commit, and \`HEAD~2\` means its grandparent.

Worked example:

1. Run \`git log --oneline\` to see a compact list.
2. Copy the short id at the start of a line.
3. Run \`git show\` followed by that id.
4. Read the message and the changed lines.

This is how you find out when and why something changed.`,
        learningObjectives: [
          "List commits with `git log` and its options",
          "Inspect one commit with `git show`",
        ],
        searchPhrases: [
          "git log oneline",
          "git show a commit",
          "what is HEAD in git",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("viewing-history-q1", "Which command prints each commit on a single line?", [
            ["`git log --single`", "That option does not exist."],
            ["`git history`", "Git has no command with this name."],
            ["`git log --oneline`", "It shows a short id and the message for each commit.", true],
            ["`git status --log`", "That option does not exist for the status command."],
          ]),
          q("viewing-history-q2", "What does `HEAD` usually refer to?", [
            ["The very first commit in the repository", "The first commit is the oldest, not the one currently checked out."],
            ["The newest commit on the remote server", "HEAD is about your own repository's current position."],
            ["The oldest branch in the repository", "HEAD points at a commit or branch, not at the age of a branch."],
            ["The commit you currently have checked out, normally through the current branch", "It marks where you are in the history.", true],
          ]),
          q("viewing-history-q3", "Which command displays the message and changes of one specific commit?", [
            ["`git show` followed by the commit id", "It prints that commit's message and the changes it introduced.", true],
            ["`git status` followed by the commit id", "The status command reports file states and does not take a commit this way."],
            ["`git add` followed by the commit id", "Adding is for staging files, not for viewing commits."],
            ["`git init` followed by the commit id", "Initializing creates repositories and does not display commits."],
          ]),
          q("viewing-history-q4", "In what order does `git log` list commits by default?", [
            ["Oldest first, starting at the first commit", "The default view does not begin at the start of the project."],
            ["Alphabetically by commit message", "Messages are not used to sort the list."],
            ["By the number of files each commit changed", "File counts play no part in the ordering."],
            ["Newest first", "The most recent commit appears at the top.", true],
          ]),
          q("viewing-history-q5", "What does `HEAD~1` refer to?", [
            ["The first commit ever made", "The number after the tilde counts steps back from HEAD, not from the start."],
            ["The parent of the current commit", "It means one step back from the commit HEAD points to.", true],
            ["The commit that will be made next", "Commits that do not exist yet cannot be named."],
            ["The latest commit on the remote", "Relative names like this one count within your own history."],
          ]),
        ],
      },
    },

    "ignoring-files": {
      lesson: {
        body: `Some files should never be committed: build output, log files, editor settings and, above all, secrets such as passwords. A file named \`.gitignore\` tells Git which untracked files to leave out. Git then stops listing them in \`git status\` and will not stage them with \`git add .\`

Each line of \`.gitignore\` is a pattern. The pattern \`*.log\` matches every file ending in \`.log\`. A trailing slash, as in \`node_modules/\`, matches a folder. A line starting with \`#\` is a comment, and a line starting with \`!\` makes an exception to an earlier pattern.

Ignore patterns only affect untracked files. If a file was already committed, adding it to \`.gitignore\` does not stop Git tracking it. You must remove it from the index first with \`git rm --cached\` followed by the file name, then commit that removal.

You should commit the \`.gitignore\` file itself so everyone who clones the project shares the same rules.

Worked example:

1. Create a file named \`.gitignore\` containing the line \`*.log\`.
2. Create \`debug.log\`.
3. Run \`git status\`.
4. Only \`.gitignore\` appears as untracked, because \`debug.log\` is ignored.`,
        learningObjectives: [
          "Write ignore patterns",
          "Explain why tracked files are not affected by new patterns",
        ],
        searchPhrases: [
          "gitignore file patterns",
          "git rm cached stop tracking file",
          "how to ignore files in git",
        ],
      },
      quest: {
        type: "practical",
        task: "In a repository, create a .gitignore that ignores all .log files and a folder named build/. Create debug.log and a file inside build/, then show with git status that they are not listed. Commit the .gitignore file and explain what you would do if debug.log had already been committed earlier.",
      },
    },

    branching: {
      lesson: {
        body: `A branch in Git is a movable pointer to a commit. It is not a copy of your files, which is why creating a branch is instant and cheap. A special pointer called \`HEAD\` marks which branch you are currently on. When you make a commit, the current branch pointer moves forward to the new commit, and other branches stay where they were.

The command \`git branch\` lists your local branches. The command \`git branch\` followed by a name creates a branch but leaves you where you are. To move to a branch, use \`git switch\` followed by its name. To create a branch and move to it in one step, use \`git switch -c\` followed by the new name. The main line of work is often a branch called \`main\`.

Branches let you try an idea or fix a bug without disturbing the stable line of work. When the work is ready, you merge it back, which the next skill covers.

Worked example:

1. Run \`git switch -c add-footer\`.
2. Edit a file and commit the change.
3. Run \`git switch main\`.
4. The edit is gone from your files, because it lives only on \`add-footer\`.`,
        learningObjectives: [
          "Explain that a branch is a movable pointer",
          "Create and switch branches with `git switch`",
        ],
        searchPhrases: [
          "what is a git branch",
          "git switch create branch",
          "git branch vs git switch",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("branching-q1", "What is a branch in Git?", [
            ["A full copy of every file in a separate folder", "Branches do not duplicate your files into folders."],
            ["A backup that is stored on a remote server", "Branches exist in your own repository and need no server."],
            ["A movable pointer to a commit", "It moves forward as you add commits while on it.", true],
            ["A read-only snapshot that can never change", "Branches change every time you commit on them."],
          ]),
          q("branching-q2", "Which command creates a new branch named `feature` and switches to it?", [
            ["`git switch feature`", "This only moves to a branch that already exists."],
            ["`git branch feature`", "This creates the branch but leaves you on your current branch."],
            ["`git branch -d feature`", "The -d flag deletes a branch."],
            ["`git switch -c feature`", "The -c flag creates the branch and moves to it in one step.", true],
          ]),
          q("branching-q3", "Which command lists your local branches?", [
            ["`git branches`", "Git has no command with this name."],
            ["`git list`", "Git has no command with this name."],
            ["`git branch`", "With no extra arguments it prints the local branches.", true],
            ["`git switch --list`", "That option does not exist."],
          ]),
          q("branching-q4", "What does `git switch main` do?", [
            ["Merges `main` into the current branch", "Combining branches is done by a different command."],
            ["Moves `HEAD` to the branch named `main` and updates your working files", "Your files change to match the branch you moved to.", true],
            ["Deletes the branch named `main`", "Deleting needs a different command and flag."],
            ["Creates a new commit on `main`", "Switching never records a commit."],
          ]),
          q("branching-q5", "You are on branch `feature` and make a commit. What moves forward?", [
            ["Every branch pointer in the repository", "Only the branch you are on is updated by a commit."],
            ["Only the pointer of the main branch", "A commit moves the branch you are standing on."],
            ["The feature branch pointer, which now points at the new commit", "The current branch follows each new commit.", true],
            ["No pointer moves until you upload the commit", "Pointers update locally the moment you commit."],
          ]),
        ],
      },
    },

    merging: {
      lesson: {
        body: `Merging combines the work from one branch into another. You first switch to the branch that should receive the work, then run \`git merge\` followed by the name of the branch to bring in.

There are two common outcomes. If the receiving branch has no new commits of its own, Git simply moves its pointer forward, which is called a fast-forward. If both branches have new commits, Git creates a merge commit that has two parents and joins the histories.

Sometimes both branches changed the same lines. Git then stops with a conflict and marks the file with the lines \`<<<<<<<\`, \`=======\` and \`>>>>>>>\` around the two competing versions. You open the file, choose or combine the correct text, and delete the marker lines. Then you stage the file with \`git add\` and finish with \`git commit\`. If you want to give up, \`git merge --abort\` returns you to the state before the merge.

Worked example:

1. Run \`git switch main\`.
2. Run \`git merge add-footer\`.
3. If Git reports a conflict, fix the marked file.
4. Run \`git add\` on it and then \`git commit\`.
5. Use \`git log --oneline --graph\` to see the result.`,
        learningObjectives: [
          "Merge one branch into another",
          "Resolve a merge conflict",
        ],
        searchPhrases: [
          "git merge tutorial",
          "how to resolve merge conflicts",
          "git fast-forward merge",
        ],
      },
      quest: {
        type: "practical",
        task: "Create a repository with one commit on main. Create a branch, change line 1 of a file there and commit, then switch back to main, change the same line differently and commit. Merge the branch into main, resolve the conflict, finish the merge, and show the result with git log --oneline --graph.",
      },
    },

    remotes: {
      lesson: {
        body: `A remote is another copy of your repository, usually hosted on a server, that you use to share work. When you clone a repository, Git automatically names the source remote \`origin\`. The command \`git remote -v\` lists your remotes with their addresses.

Three commands move commits between copies. The command \`git fetch\` downloads new commits from a remote but does not change your current branch or your files, so it is safe to run at any time. The command \`git pull\` fetches and then integrates the new commits into your current branch. The command \`git push\` uploads your local commits on the current branch to the remote.

The first time you push a new branch, you can run \`git push -u origin\` followed by the branch name. The \`-u\` flag records an upstream link, so later pushes and pulls on that branch need no extra arguments.

Worked example:

1. Run \`git remote -v\` to confirm the address of \`origin\`.
2. Run \`git fetch\` to see what teammates added.
3. Run \`git pull\` to bring those commits into your branch.
4. Make a commit and run \`git push\` to share it.`,
        learningObjectives: [
          "Explain what a remote and `origin` are",
          "Choose between `fetch`, `pull` and `push`",
        ],
        searchPhrases: [
          "git fetch vs git pull",
          "what is origin in git",
          "git push set upstream",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("remotes-q1", "What is `origin` by default?", [
            ["The first commit in the repository", "Origin names a remote, not a commit."],
            ["The name Git gives the remote you cloned from", "Cloning sets up this name automatically.", true],
            ["The name of the main branch", "Origin names a remote, not a branch."],
            ["A name that every remote is required to have", "Remotes can have other names, and you can add more than one."],
          ]),
          q("remotes-q2", "Which command downloads new commits from a remote without changing your current branch?", [
            ["`git pull`", "This downloads and then integrates the commits, so your branch changes."],
            ["`git push`", "This sends your commits out rather than downloading."],
            ["`git fetch`", "It updates your view of the remote and leaves your branch alone.", true],
            ["`git clone`", "This creates a brand new copy of a repository."],
          ]),
          q("remotes-q3", "What does `git pull` do by default?", [
            ["Uploads your commits to the remote", "Uploading is the job of a different command."],
            ["Only lists the branches on the remote", "It changes your repository rather than just listing."],
            ["Deletes local commits that the remote does not have", "Pulling does not discard your own commits."],
            ["Downloads from the remote and then integrates the new commits into your current branch", "It combines a download with an integration step.", true],
          ]),
          q("remotes-q4", "Which command uploads your local commits on the current branch to the remote?", [
            ["`git fetch`", "This downloads commits and never uploads."],
            ["`git push`", "It sends your new commits to the remote repository.", true],
            ["`git upload`", "Git has no command with this name."],
            ["`git remote -v`", "This only lists the remotes and their addresses."],
          ]),
          q("remotes-q5", "What does `git remote -v` show?", [
            ["The verbose commit history of the remote", "History is shown by the log command, not by this one."],
            ["Which remote branches have new commits", "It does not contact the remote to compare branches."],
            ["The version of Git that is installed", "Version information comes from a different option."],
            ["The names and addresses of your configured remotes", "Each remote is listed with where it fetches from and pushes to.", true],
          ]),
        ],
      },
    },

    "undoing-changes": {
      lesson: {
        body: `Everyone makes mistakes, and Git offers several ways to undo them. Choose the tool by asking where the mistake lives.

To discard edits in a file you have not staged, run \`git restore\` followed by the file name. Be careful: this permanently throws away those edits, because Git never saved them. To unstage a file while keeping your edits, run \`git restore --staged\` followed by the file name.

To undo a commit that is already shared, use \`git revert\` followed by the commit id. It creates a new commit that reverses the old one, so existing history is not rewritten and teammates are not disrupted. By contrast, \`git commit --amend\` replaces your most recent commit, which is fine for a local commit that nobody else has but risky after you have pushed it.

Commands such as \`git reset --hard\` throw away work and rewrite history, so beginners should avoid them on shared branches.

Worked example:

1. Edit \`a.txt\` by mistake and run \`git status\`.
2. Run \`git restore a.txt\` to discard the edit.
3. Later, find a bad commit with \`git log --oneline\`.
4. Run \`git revert\` followed by its id to undo it safely.`,
        learningObjectives: [
          "Discard or unstage changes with `git restore`",
          "Undo a shared commit with `git revert`",
        ],
        searchPhrases: [
          "git restore vs git revert",
          "how to undo a git commit safely",
          "git unstage a file",
        ],
      },
      quest: {
        type: "practical",
        task: "In a repository with at least two commits, edit a file and discard the edit with git restore. Then stage another edit and unstage it without losing it. Finally, pick the latest commit and undo it with git revert, and show with git log --oneline that history was kept and a new commit was added.",
      },
    },
  },

  bossQuest: {
    questions: [
      q("boss-q1", "You want your own copy of an existing project, including its full history. Which command do you use?", [
        ["`git clone` followed by the repository address", "It copies the project and all of its history into a new folder.", true],
        ["`git init` in an empty folder", "This starts a new, empty history instead of copying one."],
        ["`git add .`", "Staging works on files in a repository that already exists."],
        ["`git switch -c copy`", "That creates a branch inside a repository you already have."],
      ]),
      q("boss-q2", "You want commits in one repository, and only that one, to use a different email address. What do you do?", [
        ["Run `git config --global user.email`, which changes every repository", "The global level would change the email everywhere."],
        ["Edit the email in an old commit message", "Messages do not control the author identity of new commits."],
        ["Delete the `.git` folder and start again", "That destroys the history and is not needed to change a setting."],
        ["Run `git config user.email` with the address inside that repository", "Without a level flag this sets the local value for just that repository.", true],
      ]),
      q("boss-q3", "You changed `a.txt` and `b.txt` but want a commit that contains only `a.txt`. What do you do?", [
        ["Stage only `a.txt`, then commit", "Only staged changes are recorded in the commit.", true],
        ["Run `git commit -a`, which commits every tracked change", "That option stages every modified tracked file, including b.txt."],
        ["Delete `b.txt` first", "Deleting loses your work and is not how commits are selected."],
        ["Commit first, because staging happens automatically afterwards", "Only changes staged before the commit are recorded in it."],
      ]),
      q("boss-q4", "After running `git add`, how do you review exactly what the next commit will contain?", [
        ["`git diff`", "With no options it shows only the changes that are not staged."],
        ["`git diff --cached`", "It compares the staging area with the last commit.", true],
        ["`git log`", "This shows commits that already exist."],
        ["`git branch`", "This lists branches and says nothing about staged changes."],
      ]),
      q("boss-q5", "Which command shows a compact history with a text drawing of the branches?", [
        ["`git status --graph`", "That option does not exist for the status command."],
        ["`git graph`", "Git has no command with this name."],
        ["`git add --graph`", "That option does not exist for the add command."],
        ["`git log --oneline --graph`", "It prints one line per commit and draws the branch structure.", true],
      ]),
      q("boss-q6", "`debug.log` is already committed. You now add `*.log` to `.gitignore`. What happens to `debug.log`?", [
        ["Git immediately deletes it from all past commits", "Ignore rules never edit existing history."],
        ["Git keeps tracking it until you remove it from the index", "Ignore patterns only apply to files Git is not tracking yet.", true],
        ["Git automatically stops tracking it and removes it from the next commit", "Tracking continues until you remove the file from the index yourself."],
        ["Git refuses to read the `.gitignore` file", "The file is read normally; it just does not affect tracked files."],
      ]),
      q("boss-q7", "Which command deletes a fully merged local branch named `fix`?", [
        ["`git switch -d fix`", "With switch, the -d flag detaches HEAD and does not delete anything."],
        ["`git delete fix`", "Git has no command with this name."],
        ["`git branch -d fix`", "The -d flag removes a branch that has already been merged.", true],
        ["`git rm fix`", "This removes files from the repository, not branches."],
      ]),
      q("boss-q8", "Two branches changed the same line in different ways, and you merge them. What does Git do?", [
        ["Silently keeps the newer change", "Git never settles overlapping edits silently."],
        ["Silently keeps the change from the current branch", "Git never settles overlapping edits silently."],
        ["Stops with a conflict and marks the file for you to resolve", "You choose the final text, then stage and commit.", true],
        ["Deletes both changes", "No edits are discarded automatically."],
      ]),
      q("boss-q9", "What does git push -u origin main set up?", [
        ["A new remote called main", "Origin is the remote here, and main is the branch."],
        ["A merge of origin into main", "Pushing uploads commits and does not merge."],
        ["Sets the upstream so later pushes and pulls on that branch need no extra arguments", "The branch remembers which remote branch it follows.", true],
        ["A copy of the repository in your home folder", "Pushing does not make local copies."],
      ]),
      q("boss-q10", "A buggy commit is already pushed to a shared branch. What is the safest way to undo it?", [
        ["Use git reset --hard and force the push, rewriting shared history", "Rewriting shared history breaks the copies your teammates already have."],
        ["Delete the .git folder and clone again", "This does not change the shared history at all."],
        ["Use git commit --amend to replace the pushed commit", "Replacing a published commit rewrites shared history."],
        ["Use git revert, which adds a new commit that reverses the bad one", "History stays intact, so teammates are not disrupted.", true],
      ]),
    ],
    capstoneTask:
      "Starting from an empty folder, build a small project history: initialize a repository, set a local name and email, and add a .gitignore for *.log files. Make two commits, create a branch with a change, merge it back into main, and use git status and git diff --staged along the way. Finish by undoing one commit with git revert, then show the final history with git log --oneline --graph.",
  },
};

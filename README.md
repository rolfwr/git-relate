# git-relate

Visualize relationships between git revisions as a directed graph. Given two or more branch names, tags, or commit hashes, `git-relate` finds their common ancestors using `git merge-base` and outputs a graph showing how they relate.

## Installation and usage

### Quick start

From inside any git repository:

```bash
npx git-relate main develop v1.0
```

### Global install

```bash
npm install -g git-relate
```

Once installed, git automatically discovers it as a subcommand:

```bash
git relate main develop v1.0
```

### Output modes

By default, `git-relate` auto-detects the best output format:
- If graphviz and an inline terminal image viewer (`chafa`) are available, it renders an image
- Otherwise, it outputs a Unicode graph with colors (or plain ASCII if the terminal doesn't support Unicode)

You can also choose a specific output mode:

```bash
git relate --dot main develop v1.0       # Graphviz DOT format to stdout
git relate --ascii main develop v1.0     # Plain ASCII graph
git relate --display main develop v1.0   # Force image rendering (requires graphviz + chafa or display)
```

Pipe DOT output to graphviz to render manually:

```bash
git relate --dot main develop v1.0 | dot -Tpng > graph.png
```

### Running against a different repository

Use `git -C` to point at another repository:

```bash
git -C /path/to/other/repo relate main develop v1.0
```

### Prerequisites

- **git** (any recent version)
- **Node.js** >= 18
- **graphviz** (optional, for `dot` and `display` modes) — `apt install graphviz` or `brew install graphviz`
- **chafa** or **ImageMagick** (optional, for `display` mode)

## Development

### Setup

Clone the repository and install dependencies:

```bash
git clone https://github.com/rolfwr/git-relate.git
cd git-relate
npm install
```

### Edit-test cycle

After editing the TypeScript source in `src/`, run it directly against another git repository using `tsx` (included as a dev dependency):

```bash
cd /path/to/some/repo
npx --prefix /path/to/git-relate tsx /path/to/git-relate/src/git-relate.ts --ascii main develop v1.0
```

### Using npm link

Use `npm link` to install your local build as a global command. After linking, rebuild and test from any repository:

```bash
npm link
npm run build
cd /path/to/some/repo
git relate main develop v1.0
```

### Running tests

```bash
npm test
```

## How it works

For each pair of input revisions, `git-relate` uses `git merge-base` to find their common ancestor. It then recursively discovers the relationships between all found revisions, computes the nearest ancestors (filtering out transitive relationships), and outputs a graph where:

- Each node shows the revision name(s), short hash, commit message, and date
- Each edge shows the number of commits between connected revisions

## License

MIT

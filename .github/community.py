"""Check only text introduced by a PR. Never execute submitted code."""
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

from lingua import Language, LanguageDetectorBuilder


def git(*args):
    return subprocess.check_output(["git", *args])


def lines_changed(base, path):
    patch = git("diff", "--no-ext-diff", "--no-textconv", "--unified=0",
                base, "HEAD", "--", path).decode("utf-8", "replace")
    number = 0
    for line in patch.splitlines():
        match = re.match(r"^@@ -[0-9,]+ \+(\d+)", line)
        if match:
            number = int(match[1])
        elif number and line.startswith("+"):
            yield number, line[1:]
            number += 1


DOCS = {".md", ".mdx", ".rst", ".txt", ".adoc"}
CODE = {".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".css", ".sh",
        ".c", ".h", ".cpp", ".swift", ".rs", ".go", ".yml", ".yaml", ".sql", ".html"}
SKIP = {"translations", "locale", "locales", "i18n", "l10n", "vendor", "third_party",
        "node_modules", "dist", "licenses", "generated", "fixtures"}
LINK = re.compile(r'\]\(<?([^\s)>]+)>?(?:\s+"[^"]*")?\)')
detector = LanguageDetectorBuilder.from_all_languages().with_low_accuracy_mode().build()


def english_problem(line):
    text = re.sub(r"`[^`]*`|https?://\S+|<[^>]*>|\]\([^)]*\)", " ", line)
    words = re.findall(r"[^\W\d_]+", text, flags=re.UNICODE)
    if len(words) < 8 or sum(map(len, words)) < 40:
        return None
    guesses = detector.compute_language_confidence_values(" ".join(words))
    if guesses and guesses[0].language != Language.ENGLISH and guesses[0].value >= 0.95:
        return "Use English for original prose (detected %s). Keep quotations in blockquotes." % guesses[0].language.name.title()
    return None


def check(base):
    tracked = {os.fsdecode(p) for p in git("ls-files", "-z").split(b"\0") if p}
    targets = tracked | {str(parent) for p in tracked for parent in Path(p).parents}
    paths = git("diff", "--name-only", "--diff-filter=ACMRT", "-z", base, "HEAD")
    for item in paths.split(b"\0"):
        if not item:
            continue
        path = Path(os.fsdecode(item))
        ext = path.suffix.lower()
        if ext not in DOCS | CODE or SKIP.intersection(path.parts) or path.is_symlink():
            continue
        if re.search(r"\.(?:pt|es|fr|de|zh|ja|it)(?:[-_][a-z]+)?\.", path.name, re.I):
            continue
        if path.stat().st_size > 1_000_000 or ".min." in path.name:
            continue
        content = path.read_text(encoding="utf-8", errors="replace").splitlines()
        changed = dict(lines_changed(base, str(path)))
        fence = ""
        for i, line in enumerate(content, 1):
            text = line.strip()
            if ext in DOCS and text.startswith(("```", "~~~")):
                if not fence or text.startswith(fence):
                    fence = "" if fence else text[:3]
                continue
            if i not in changed or fence or not text:
                continue
            if ext in {".md", ".mdx"}:
                for dest in LINK.findall(re.sub(r"`[^`]*`", "", text)):
                    if dest.startswith(("/", "#", "mailto:", "http:", "https:")):
                        continue
                    target = unquote(urlsplit(dest).path)
                    if target and os.path.normpath(path.parent / target) not in targets:
                        yield path, i, "Relative link has no tracked target: " + target
            if ext in DOCS and (text.startswith((">", "|", "![", "<", "[")) or line.startswith("    ")):
                continue
            if ext in CODE and not text.startswith(("# ", "// ", "/* ", "* ", "-- ", "<!-- ")):
                continue
            issue = english_problem(text)
            if issue:
                yield path, i, issue


if __name__ == "__main__":
    base = sys.argv[1]
    if not re.fullmatch(r"[a-f0-9]{40}", base):
        raise SystemExit("Expected the pull request base SHA")
    failed = subprocess.run(["git", "diff", "--check", base, "HEAD"]).returncode != 0
    for file, line, message in check(base):
        print(f"  {file}:{line} — {message}")
        failed = True
    if failed:
        raise SystemExit("Check the changed lines above. See CONTRIBUTING.md.")
    print("Community checks passed.")

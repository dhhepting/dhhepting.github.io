
# How many commits does the PR hold, and what do they touch?
gh pr view 45 --json commits,changedFiles,additions,deletions \
  --jq '{commits: (.commits|length), files: .changedFiles, add: .additions, del: .deletions, shas: [.commits[].oid]}'

# Top few commits on the branch
git log --oneline -5 dhhepting-patch-2

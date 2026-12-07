
git merge --abort
git checkout master && git pull

# See what the PR actually changes (should be just the README)
gh pr diff 45 --name-only
gh pr diff 45

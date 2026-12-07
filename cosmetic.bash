
sed -i '' '/deploy-uregina.yml)$/a\
' README.md     # macOS; on Linux drop the '' after -i
git commit -am "README: separate badge from intro" && git push

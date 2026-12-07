
grep -rl '<title> |' _site | wc -l      # expect ~174
grep -rl '<title> |' _site | sort       # the pages that need a title

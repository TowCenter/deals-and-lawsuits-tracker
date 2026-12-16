#!/bin/sh
# Run from the repository root. A fresh cache keeps snapshot dates consistent.
set -eu
cache=$(mktemp -d)
echo "Snapshot inputs in $cache"
curl -fsSL https://raw.githubusercontent.com/palewire/news-homepages/main/newshomepages/sources/sites.csv -o "$cache/palsites.csv"
curl -fsSL https://ai-deals-lawsuit.s3.us-east-2.amazonaws.com/deals_lawsuits_data.json -o "$cache/deals.json"
curl -fsSL https://raw.githubusercontent.com/ai-robots-txt/ai.robots.txt/main/robots.txt -o "$cache/bots.txt"
python3 scripts/robots/fetch.py "$cache"
python3 scripts/robots/compile.py "$cache"
node scripts/robots/build.mjs "$cache"
python3 scripts/robots/profiles.py "$cache"
node --test tests/robots.test.js

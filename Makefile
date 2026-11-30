.PHONY: plan-site plan-check

plan-site:
	python3 tools/plan-site/build.py

plan-check: plan-site
	python3 tools/plan-site/check.py

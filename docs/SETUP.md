# Putting Daily Grace online

About 20 minutes, once, on a computer. You need the `gbmfamily` GitHub sign-in and access to the DNS for gbmfamily.org. The steps are the same as for the hymns site.

1. **Repository.** On github.com, New repository, name `daily-grace`, Public, no README. Create.
2. **Pages.** Repository → Settings → Pages → Source: **GitHub Actions**.
3. **Key.** Open <https://github.com/settings/personal-access-tokens/new>. Name: Daily Grace Console. Resource owner: gbmfamily. Only select repositories: `daily-grace`. Permissions: **Contents: Read and write** and **Workflows: Read and write**. Generate it and keep a copy in your password manager.
4. **Install.** Unzip `daily-grace-1.0.0.zip` and open `daily-grace/admin/index.html` in Chrome or Edge. Paste the key and Connect. Under Updates, choose `daily-grace-install-1.0.0.gbmd`, then Install.
5. **Wait for the green tick** in the repository's Actions tab, about two minutes. If the first run failed because Pages was not on yet, choose Re-run all jobs.
6. **DNS.** Add a CNAME record: name `dailygrace`, value `gbmfamily.github.io` (on Cloudflare: DNS only, grey cloud).
7. **Domain.** Repository → Settings → Pages → Custom domain: `dailygrace.gbmfamily.org`, Save. When the check passes, tick Enforce HTTPS.

Until the domain works, the github.io address shows pages without their styling. That is expected.

From then on use the console at **https://dailygrace.gbmfamily.org/admin/**, on any device.

To use another address, change `siteUrl` in `data/site.json` and `admin/config.js` before installing.

The repository is public, so an edition that is "hidden" is off the website, but anyone who goes looking on GitHub could still find its text.

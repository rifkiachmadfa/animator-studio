# Package Import and Render Security

Treat every uploaded ZIP and asset as untrusted. The package format is declarative only.

Required controls: path normalization and traversal rejection; symlink rejection; file count/size/expanded-size limits; allowlisted extensions and MIME sniffing; schema validation; asset reference allowlisting; no remote URLs by default; no scripts or executable binaries; no dynamic imports/eval; isolated non-root render worker; no network egress; CPU/memory/time quotas; temporary directory cleanup; signed expiring download URLs; audit logging and package hashes.

Do not expose the worker's filesystem or process environment to scene content.

#!/usr/bin/env python3
"""Read-only preservation checks with the restored CMS and isolated Cinema bootstrap.

No file is written unless --output is explicitly provided. Environment file
contents and credentials are never printed; only paths, sizes and hashes appear.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import sys


# The approved Neon integration restores these original CMS files unchanged.
# Backend comparisons remain explicit: approved integration edits are reported,
# never silently exempted from the original-source diff.
CMS_SOURCE_FILES = frozenset({
    "Frontend/src/App.tsx",
    "Frontend/src/styles.css",
    "Frontend/src/components/CmsLayout.tsx",
    "Frontend/src/components/EntityRows.tsx",
    "Frontend/src/components/FormActions.tsx",
    "Frontend/src/components/ModalDialog.tsx",
    "Frontend/src/components/Panel.tsx",
    "Frontend/src/components/ToastMessage.tsx",
    "Frontend/src/pages/ContentsPage.tsx",
    "Frontend/src/pages/LevelsPage.tsx",
    "Frontend/src/pages/LockscreenPage.tsx",
    "Frontend/src/pages/LoginPage.tsx",
    "Frontend/src/pages/TopicsPage.tsx",
    "Frontend/src/hooks/useCmsController.ts",
    "Frontend/src/lib/api.ts",
    "Frontend/src/lib/types.ts",
    "Frontend/src/utils/cms.ts",
    "Frontend/public/stack.png",
})


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def tracked_inventory(directory: Path, root: Path) -> dict[str, dict[str, str | int]]:
    return {
        str(path.relative_to(root)): {"sha256": sha256(path), "size": path.stat().st_size}
        for path in sorted(directory.rglob("*"))
        if path.is_file()
        and "node_modules" not in path.relative_to(root).parts
        and ".git" not in path.relative_to(root).parts
    }


def differences(expected: dict, actual: dict) -> dict[str, list[str]]:
    expected_names, actual_names = set(expected), set(actual)
    return {
        "missing": sorted(expected_names - actual_names),
        "added": sorted(actual_names - expected_names),
        "changed": sorted(
            name for name in expected_names & actual_names
            if expected[name]["sha256"] != actual[name]["sha256"]
        ),
    }


def equal(result: dict[str, list[str]]) -> bool:
    return not any(result.values())


def dist_manifest(inventory: dict, prefix: str) -> dict:
    entries = {
        name: entry for name, entry in inventory.items()
        if name.startswith(prefix + "/")
    }
    canonical = "\n".join(
        f"{entry['sha256']}  {entry['size']}  {name[len(prefix) + 1:]}"
        for name, entry in sorted(entries.items())
    )
    return {
        "files": len(entries),
        "manifest_sha256": hashlib.sha256(canonical.encode()).hexdigest(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, help="Directory containing the captured manifest.json and Frontend source")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2], help="Repository root")
    parser.add_argument("--output", type=Path, help="Explicitly write a JSON report to this path")
    args = parser.parse_args()
    root = args.root.resolve()
    try:
        baseline = args.baseline or Path(Path("/private/tmp/troond-cinema-baseline-path.txt").read_text().strip())
        baseline = baseline.resolve()
        original = json.loads((baseline / "manifest.json").read_text())
        current = {}
        for name in ("Frontend", "Backend"):
            current.update(tracked_inventory(root / name, root))

        retained_shared = {
            name: entry for name, entry in original.items()
            if name.startswith("Frontend/src/")
            and name != "Frontend/src/main.tsx"
            and name not in CMS_SOURCE_FILES
        }
        current_shared = {name: current[name] for name in retained_shared if name in current}
        shared_diff = differences(retained_shared, current_shared)
        cms_original = {name: original[name] for name in CMS_SOURCE_FILES if name in original}
        cms_current = {name: current[name] for name in CMS_SOURCE_FILES if name in current}
        cms_missing_baseline = sorted(CMS_SOURCE_FILES - original.keys())
        cms_diff = differences(cms_original, cms_current)
        cms_ok = not cms_missing_baseline and equal(cms_diff)
        bootstrap = (root / "Frontend/src/main.tsx").read_text()
        route_source = (root / "Frontend/src/utils/cinema-routing.ts").read_text()
        cms_entry = (root / "Frontend/src/CmsApp.tsx").read_text()
        cinema_entry = (root / "Frontend/src/CinemaApp.tsx").read_text()
        bootstrap_checks = {
            "exact_cinema_namespace": "return path === '/cinema' || path.startsWith('/cinema/');" in route_source,
            "namespace_selects_app": "lazy(isCinemaPath(window.location.pathname)" in bootstrap,
            "separate_app_imports": "import('./CinemaApp')" in bootstrap and "import('./CmsApp')" in bootstrap,
            "no_root_redirect": "replaceState" not in bootstrap and "location.replace" not in bootstrap and "location.assign" not in bootstrap,
            "styles_loaded_per_app": "./styles.css" not in bootstrap and "./cinema.css" not in bootstrap and "import './styles.css'" in cms_entry and "import './cinema.css'" in cinema_entry,
        }
        bootstrap_ok = all(bootstrap_checks.values())
        original_backend = {name: entry for name, entry in original.items() if name.startswith("Backend/")}
        current_backend = {name: entry for name, entry in current.items() if name.startswith("Backend/")}
        backend_diff = differences(original_backend, current_backend)
        env_paths = ("Frontend/.env", "Backend/.env")
        environment = {
            name: {"status": "PASS" if name in original and name in current and original[name]["sha256"] == current[name]["sha256"] else "FAIL"}
            for name in env_paths
        }
        dist = {}
        for prefix in ("Frontend/dist", "Backend/dist"):
            before = {name: entry for name, entry in original.items() if name.startswith(prefix + "/")}
            after = {name: entry for name, entry in current.items() if name.startswith(prefix + "/")}
            delta = differences(before, after)
            dist[prefix] = {"status": "PASS" if equal(delta) else "FAIL", "before": dist_manifest(original, prefix), "after": dist_manifest(current, prefix), "differences": delta}

        package_before = json.loads((baseline / "Frontend/package.json").read_text())
        package_after = json.loads((root / "Frontend/package.json").read_text())
        approved = {"dependencies": {"zod", "qrcode"}, "devDependencies": {"@types/qrcode"}, "peerDependencies": set(), "optionalDependencies": set()}
        dependency_changes = []
        for section, additions in approved.items():
            old, new = package_before.get(section, {}), package_after.get(section, {})
            for name, version in old.items():
                if new.get(name) != version:
                    dependency_changes.append(f"{section}.{name}: original declaration changed or removed")
            for name in new.keys() - old.keys():
                if name not in additions:
                    dependency_changes.append(f"{section}.{name}: unapproved dependency added")
        changed_original_scripts = [name for name, value in package_before.get("scripts", {}).items() if package_after.get("scripts", {}).get(name) != value]
        checks = {
            "cms_restoration": {
                "status": "PASS" if cms_ok else "FAIL",
                "checked_files": len(CMS_SOURCE_FILES),
                "required_original_files": sorted(CMS_SOURCE_FILES),
                "missing_from_baseline": cms_missing_baseline,
                "differences": cms_diff,
                "reason": "CMS at / is restored byte-for-byte; Cinema remains under /cinema.",
            },
            "bootstrap_isolation": {"status": "PASS" if bootstrap_ok else "FAIL", "checks": bootstrap_checks, "scope": "Static source check; browser routing and CSS regression are verified separately."},
            "retained_shared_source": {"status": "PASS" if equal(shared_diff) else "FAIL", "checked_files": len(retained_shared), "authorized_bootstrap_exception": "Frontend/src/main.tsx", "differences": shared_diff},
            "backend_original_tree": {"status": "PASS" if equal(backend_diff) else "FAIL", "checked_files": len(original_backend), "differences": backend_diff},
            "environment_files": environment,
            "dist": dist,
            "dependency_declarations": {"status": "PASS" if not dependency_changes else "FAIL", "issues": dependency_changes},
            "original_npm_scripts": {"status": "PASS" if not changed_original_scripts else "FAIL", "changed": changed_original_scripts},
        }
        passed = (
            cms_ok and bootstrap_ok and equal(shared_diff) and equal(backend_diff)
            and all(item["status"] == "PASS" for item in environment.values())
            and all(item["status"] == "PASS" for item in dist.values())
            and not dependency_changes and not changed_original_scripts
        )
        report = {"status": "PASS" if passed else "FAIL", "root": str(root), "baseline": str(baseline), "checks": checks}
    except (OSError, ValueError, TypeError, KeyError) as error:
        report = {"status": "FAIL", "error": f"Preservation baseline could not be verified: {type(error).__name__}"}
        passed = False
    serialized = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(serialized)
    sys.stdout.write(serialized)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())

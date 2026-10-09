"""Report installed conversion-library versions without importing optional tools."""

import sys
from importlib.metadata import PackageNotFoundError, version


def main():
    print(f"python version         {sys.version}")
    for distribution in (
        "stix",
        "cybox",
        "mixbox",
        "stixmarx",
        "pycountry",
        "maec",
        "lxml",
        "stix2-validator",
        "stix2-elevator",
        "misp-stix",
    ):
        try:
            installed = version(distribution)
        except PackageNotFoundError:
            installed = "not installed (optional)"
        print(f"{distribution:22} {installed}")


if __name__ == "__main__":
    main()

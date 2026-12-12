# qpdf and libjpeg-turbo source versions and verified release hashes.

QPDF_VERSION="12.4.2"
LIBJPEG_TURBO_VERSION="3.0.4"

# qpdf-12.4.2.tar.gz, checked against the signed qpdf-12.4.2.sha256 on 2026-11-23.
QPDF_TARBALL_SHA256="8a58af5b6141319287c1883bec8bd1bd545b7567b7fc5e6ce5d25a1c85f36397"
# libjpeg-turbo-3.0.4.tar.gz release asset (not GitHub's tag archive, which
# upstream doesn't sign and GitHub may regenerate); signature verified 2026-11-23.
LIBJPEG_TURBO_TARBALL_SHA256="99130559e7d62e8d695f2c0eaeef912c5828d5b84a0537dcb24c9678c9d5b76b"

qpdf_tarball_url() {
    echo "https://github.com/qpdf/qpdf/releases/download/v$QPDF_VERSION/qpdf-$QPDF_VERSION.tar.gz"
}

libjpeg_turbo_tarball_url() {
    echo "https://github.com/libjpeg-turbo/libjpeg-turbo/releases/download/$LIBJPEG_TURBO_VERSION/libjpeg-turbo-$LIBJPEG_TURBO_VERSION.tar.gz"
}

# verify_sha256 <file> <expected> <log-prefix>
# Deletes the file and exits 1 on mismatch, so a tampered or regenerated
# tarball is never extracted and never left behind for a cached rerun.
verify_sha256() {
    local file="$1" expected="$2" prefix="${3:-[qpdf-pins]}" actual
    actual="$(shasum -a 256 "$file" | awk '{print $1}')"
    if [[ "$actual" != "$expected" ]]; then
        echo "$prefix checksum mismatch for $(basename "$file")" >&2
        echo "$prefix   expected: $expected" >&2
        echo "$prefix   actual:   $actual" >&2
        echo "$prefix refusing to extract. If upstream really changed, verify the new" >&2
        echo "$prefix hash against its signed release asset (see Scripts/lib/qpdf-pins.sh)" >&2
        echo "$prefix before updating the pin; never paste the 'actual' value above." >&2
        rm -f "$file"
        exit 1
    fi
}

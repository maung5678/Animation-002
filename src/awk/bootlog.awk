# =============================================================================
#  bootlog.awk  ·  AWK
#  The opening scene of the film shows the *real* build log of the film.
#  This filter keeps exactly 24 lines of it for the terminal: every warning,
#  the first line of every pipeline stage, then the second line of every
#  stage, the third… (round-robin, so every language gets its say).
#
#  usage: awk -f bootlog.awk build.log > bootlog.json
# =============================================================================
BEGIN { want = 24; n = 0; cnt = 0 }

/^\[[a-z0-9+]+\] / {
    tag  = substr($0, 2, index($0, "]") - 2)
    text = substr($0, index($0, "]") + 2)
    gsub(/\033\[[0-9;]*[A-Za-z]/, "", text)          # strip ANSI colours
    gsub(/\t/, "  ", text)
    if (text ~ /^[ ]*$/ || text ~ /^[ ]*[0-9]* \|/ || text ~ /^[ ]*\|/) next   # skip blanks & gcc excerpts
    if (length(text) > 84) text = substr(text, 1, 81) "..."
    n++
    K[n] = ++per[tag]                                  # n-th line of this stage
    T[n] = tag
    X[n] = text
    W[n] = (tolower(text) ~ /warning:/) ? 1 : 0
}

END {
    for (i = 1; i <= n; i++)                          # 1) every warning
        if (W[i] && cnt < want) { pick[i] = 1; cnt++ }
    for (i = 1; i <= n && cnt < want; i++)            # 2) first line of every stage
        if (!(T[i] in seen)) {
            seen[T[i]] = 1
            if (!(i in pick)) { pick[i] = 1; cnt++ }
        }
    for (p = 2; cnt < want && p <= n; p++) {          # 3) round-robin by stage
        any = 0
        for (i = 1; i <= n && cnt < want; i++)
            if (K[i] == p) { any = 1; if (!(i in pick)) { pick[i] = 1; cnt++ } }
        if (!any) break
    }

    printf "[\n"
    out = 0
    for (i = 1; i <= n && out < want; i++) {
        if (!(i in pick)) continue
        t = X[i]
        gsub(/\\/, "\\\\", t)
        gsub(/"/, "\\\"", t)
        printf "%s  {\"tag\": \"%s\", \"text\": \"%s\", \"warn\": %s}", (out ? ",\n" : ""), T[i], t, (W[i] ? "true" : "false")
        out++
    }
    while (out < want) {
        printf "%s  {\"tag\": \"make\", \"text\": \"Nothing to be done.\", \"warn\": false}", (out ? ",\n" : "")
        out++
    }
    printf "\n]\n"
    printf "[awk] boot log: %d lines read, %d kept, %d flagged\n", n, out, cnt_warn() > "/dev/stderr"
}

function cnt_warn(   i, c) { c = 0; for (i = 1; i <= n; i++) c += W[i]; return c }

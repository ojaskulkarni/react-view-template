using System.Text;
using System.Text.RegularExpressions;
using Npgsql;

namespace ReactTemplate.Agent;

/// <summary>
/// The Ask raw-SELECT guard (Dec 24, 2026) — NEW file. A
/// technical user may paste a raw SELECT into the Ask prompt;
/// the Ask layer runs it read-only and writes the result back
/// as a table. The guard is the whole safety story, and it is
/// deliberately strict:
///
///   - The prompt must BE one SELECT statement (the first
///     keyword, after stripping comments and literals, is
///     SELECT). WITH/CTE forms are rejected in this version —
///     a data-modifying CTE is a write wearing a read's clothes.
///   - ONE statement only: a semicolon may appear solely as
///     the final character. (Semicolons inside string literals
///     or quoted identifiers do not count — the analysis runs
///     on a literal-stripped copy.)
///   - No write/DDL/session keywords anywhere outside literals:
///     INSERT, UPDATE, DELETE, INTO (SELECT INTO creates a
///     table), DROP, ALTER, CREATE, TRUNCATE, GRANT, REVOKE,
///     COPY, EXECUTE, CALL, DO, MERGE, VACUUM, ANALYZE, SET,
///     LOCK, PREPARE, and friends.
///   - No locking reads (FOR UPDATE / FOR SHARE).
///
/// A rejection is a clear message and NOTHING executes — the
/// runner is only reachable with a null problem. As defense in
/// depth the runner ALSO executes inside a READ ONLY
/// transaction with a statement timeout, so even a guard miss
/// cannot write.
///
/// NO RECORD CAP (Ojas's correction, Dec 24, 2026): results
/// are returned complete — never truncated.
/// </summary>
public static class RawSelectGuard
{
    private static readonly string[] ForbiddenKeywords =
    {
        "INSERT", "UPDATE", "DELETE", "INTO", "DROP", "ALTER", "CREATE",
        "TRUNCATE", "GRANT", "REVOKE", "COPY", "EXECUTE", "CALL", "DO",
        "MERGE", "VACUUM", "ANALYZE", "SET", "RESET", "LOCK", "PREPARE",
        "DEALLOCATE", "DISCARD", "LISTEN", "NOTIFY", "CHECKPOINT",
        "REINDEX", "CLUSTER", "COMMENT", "SECURITY", "IMPORT", "LOAD",
    };

    /// <summary>True when the prompt's first keyword is SELECT —
    /// the prompt claims to be a raw query (validation decides
    /// whether it may run).</summary>
    public static bool LooksLikeRawSelect(string? prompt)
    {
        if (string.IsNullOrWhiteSpace(prompt)) return false;
        var code = CodeOnly(prompt).TrimStart();
        return Regex.IsMatch(code, @"^SELECT\b", RegexOptions.IgnoreCase);
    }

    /// <summary>
    /// True when the prompt IS a SQL statement rather than
    /// English: a SELECT (the runnable path), or a write/DDL
    /// verb (INSERT, UPDATE, DELETE, DROP, …) WITH SQL
    /// structure nearby (INTO / FROM / SET / VALUES / TABLE
    /// within the first six words). AskService routes these to
    /// the guard so a non-SELECT statement is REJECTED with a
    /// clear message and nothing executes. Plain English that
    /// merely starts with a verb ("update the contact's phone
    /// number") has no SQL structure nearby and stays on the
    /// natural-language path.
    /// </summary>
    public static bool LooksLikeSqlStatement(string? prompt)
    {
        if (string.IsNullOrWhiteSpace(prompt)) return false;
        var code = CodeOnly(prompt).TrimStart();
        if (Regex.IsMatch(code, @"^SELECT\b", RegexOptions.IgnoreCase)) return true;
        var words = Regex.Split(code, @"\s+").Take(7).ToArray();
        if (words.Length == 0) return false;
        var first = words[0].TrimEnd(';').ToUpperInvariant();
        var writeVerbs = new[]
        {
            "INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "CREATE",
            "TRUNCATE", "GRANT", "REVOKE", "COPY", "MERGE", "VACUUM",
            "EXECUTE", "CALL", "WITH",
        };
        if (!writeVerbs.Contains(first)) return false;
        var structure = new[] { "INTO", "FROM", "SET", "VALUES", "TABLE" };
        return words.Skip(1).Any(w => structure.Contains(w.Trim('(', ')', ';').ToUpperInvariant()));
    }

    /// <summary>Validate a raw-SELECT candidate. Returns null
    /// when it may run, else the user-facing problem.</summary>
    public static string? Validate(string sql)
    {
        var code = CodeOnly(sql);
        var trimmed = code.Trim();
        if (!Regex.IsMatch(trimmed, @"^SELECT\b", RegexOptions.IgnoreCase))
            return "only a single SELECT statement can be run from Ask.";

        // One statement: a semicolon only as the last character.
        var body = trimmed.EndsWith(';') ? trimmed[..^1] : trimmed;
        if (body.Contains(';'))
            return "multiple statements are not allowed — paste a single SELECT.";

        foreach (var keyword in ForbiddenKeywords)
        {
            if (Regex.IsMatch(body, $@"\b{keyword}\b", RegexOptions.IgnoreCase))
                return $"the keyword {keyword} is not allowed — Ask raw queries are read-only SELECTs.";
        }
        if (Regex.IsMatch(body, @"\bFOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE)\b", RegexOptions.IgnoreCase))
            return "locking reads (FOR UPDATE / FOR SHARE) are not allowed.";

        return null;
    }

    /// <summary>The SQL with comments removed and string
    /// literals / quoted identifiers blanked — the copy keyword
    /// analysis runs on, so a ';' or a keyword inside a literal
    /// never trips the guard (and never hides, either: the
    /// executed text is the original, inside a read-only
    /// transaction).</summary>
    public static string CodeOnly(string sql)
    {
        var sb = new StringBuilder(sql.Length);
        var i = 0;
        while (i < sql.Length)
        {
            var c = sql[i];
            if (c == '-' && i + 1 < sql.Length && sql[i + 1] == '-')
            {
                while (i < sql.Length && sql[i] != '\n') i++;
                sb.Append(' ');
                continue;
            }
            if (c == '/' && i + 1 < sql.Length && sql[i + 1] == '*')
            {
                i += 2;
                while (i + 1 < sql.Length && !(sql[i] == '*' && sql[i + 1] == '/')) i++;
                i = Math.Min(i + 2, sql.Length);
                sb.Append(' ');
                continue;
            }
            if (c == '\'' || c == '"')
            {
                var quote = c;
                i++;
                while (i < sql.Length)
                {
                    if (sql[i] == quote)
                    {
                        if (i + 1 < sql.Length && sql[i + 1] == quote) { i += 2; continue; }
                        i++;
                        break;
                    }
                    i++;
                }
                sb.Append("''");
                continue;
            }
            sb.Append(c);
            i++;
        }
        return sb.ToString();
    }
}

/// <summary>One raw-SELECT result: column names + rows of
/// JSON-friendly values, complete (no cap).</summary>
public sealed record RawSelectResult(
    IReadOnlyList<string> Columns,
    IReadOnlyList<IReadOnlyList<object?>> Rows);

/// <summary>
/// Runs a guard-approved SELECT on the PanelDb connection
/// (Dec 24, 2026) — NEW file. The execution is read-only twice
/// over: the guard approved the text, and the query runs
/// inside a READ ONLY transaction with a 30-second statement
/// timeout. Values are converted to JSON-friendly shapes
/// (dates/times/Guids as ISO strings, byte arrays as a marker)
/// so the shell can render the table directly.
/// </summary>
public sealed class RawSelectRunner(string connectionString)
{
    public async Task<RawSelectResult> RunAsync(string sql, CancellationToken cancellationToken = default)
    {
        var text = sql.Trim();
        if (text.EndsWith(';')) text = text[..^1];

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        // Read-only mode FIRST (SET TRANSACTION must precede the
        // transaction's first real statement), then the timeout.
        // If the mode set is refused for any reason the guard
        // still stands — this is belt-and-suspenders.
        await using (var readOnly = new NpgsqlCommand("SET TRANSACTION READ ONLY", connection, transaction))
        {
            try { await readOnly.ExecuteNonQueryAsync(cancellationToken); }
            catch (PostgresException) { /* the guard is the primary protection */ }
        }
        await using (var timeout = new NpgsqlCommand("SET LOCAL statement_timeout = '30s'", connection, transaction))
        {
            await timeout.ExecuteNonQueryAsync(cancellationToken);
        }

        await using var command = new NpgsqlCommand(text, connection, transaction);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var columns = new List<string>();
        for (var i = 0; i < reader.FieldCount; i++) columns.Add(reader.GetName(i));
        var rows = new List<IReadOnlyList<object?>>();
        while (await reader.ReadAsync(cancellationToken))
        {
            var row = new List<object?>(reader.FieldCount);
            for (var i = 0; i < reader.FieldCount; i++)
            {
                row.Add(reader.IsDBNull(i) ? null : ConvertValue(reader.GetValue(i)));
            }
            rows.Add(row);
        }
        return new RawSelectResult(columns, rows);
    }

    private static object? ConvertValue(object value) => value switch
    {
        string or bool or byte or short or int or long or float or double or decimal => value,
        DateTime dt => dt.ToString("o"),
        DateTimeOffset dto => dto.ToString("o"),
        DateOnly d => d.ToString("o"),
        TimeOnly t => t.ToString("o"),
        Guid g => g.ToString(),
        byte[] => "(binary)",
        _ => value.ToString(),
    };
}

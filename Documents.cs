using System.Threading;
using System;
using System.Collections.Generic;

// The walker exposes direct children only. Never request children of a Document.
internal interface INode
{
    bool IsDocument { get; }
    bool Visible { get; }
    string Value { get; }
    string LegacyValue { get; }
    IEnumerable<INode> Children();
}

internal sealed class Page
{
    public const string Absent = "Нет видимого документа";
    public const string NoValue = "Нет Value документа";
    public const string Other = "Нет документа магазина";
    public const string Multiple = "Несколько документов магазина";
    public readonly string Url, Status;
    public Page(string url, string status = null) { Url = url; Status = status; }

    public static Page Select(INode root, CancellationToken token = default)
    {
        var pending = new Queue<INode>();
        pending.Enqueue(root);
        string store = null, community = null;
        int count = 0, communities = 0, visited = 0;
        bool missing = false;
        while (pending.Count != 0)
        {
            token.ThrowIfCancellationRequested();
            foreach (var node in pending.Dequeue().Children())
            {
                token.ThrowIfCancellationRequested();
                if (++visited > 1500) return new Page(null, "Превышен лимит обхода UIA");
                if (!node.IsDocument) { pending.Enqueue(node); continue; }
                if (!node.Visible) continue;
                count++;
                string value = node.Value;
                if (string.IsNullOrWhiteSpace(value)) value = node.LegacyValue;
                if (string.IsNullOrWhiteSpace(value)) { missing = true; continue; }
                if (value.StartsWith("https://store.steampowered.com/", StringComparison.Ordinal))
                {
                    if (store != null) return new Page(null, Multiple);
                    store = value;
                }
                else if (value.StartsWith("https://steamcommunity.com/", StringComparison.Ordinal))
                {
                    community = value;
                    communities++;
                }
            }
        }
        // Unknown documents could hide another store page.
        if (missing) return new Page(null, NoValue);
        if (store != null) return new Page(store);
        if (communities == 1) return new Page(community);
        return new Page(null, count == 0 ? Absent : Other);
    }
}

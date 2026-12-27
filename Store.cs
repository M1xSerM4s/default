using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

internal static class Store
{
    internal const string Home = "https://store.steampowered.com/";
    internal const string Specials = Home + "specials/";
    const string Marker = "_cdn=akamai";
    static readonly HashSet<string> Keys = new HashSet<string>((
        "term tags sort_by category1 category2 category3 supportedlang os specials filter " +
        "displayterm developer publisher franchise maxprice price page p start count " +
        "controllersupport languages hidef2p infinite ndl dlc appid " +
        "l cc snr x utm_source utm_medium utm_campaign utm_content utm_term " +
        "tab sort genre curator_clanid").Split(' '));
    static readonly Regex Unsafe = new Regex(
        @"[\p{C}""\\<>%]|(?:https?|steam|javascript|data|file):|//|[a-z0-9_-]{40,}|(?:token|password|secret|sessionid|api_?key|bearer|authcode)\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    static bool Number(string s) => Regex.IsMatch(s, @"\A[0-9]+\z") && uint.TryParse(s,out var n) && n > 0;

    static string Route(string path)
    {
        if (path.Length == 0) return "/";
        if (path.StartsWith("/") || path.Contains("//")) return null;
        string[] parts = path.TrimEnd('/').Split('/');
        for (int i=0; i<parts.Length; ++i)
        {
            string s = Uri.UnescapeDataString(parts[i]);
            if (s.Length > 200 || s.Trim().Length == 0 || s.Trim() == "." || s.Trim() == ".." ||
                Regex.IsMatch(s, @"(?i)^(?:[a-f0-9]{32,}|[a-z0-9]{40,})$") ||
                !Regex.IsMatch(s, @"\A[\p{L}\p{M}\p{N}_.!~'()+, -]+\z") ||
                Regex.IsMatch(s, @"\A(?:ajax.*|login|account|checkout|cart|agecheck|redirect|oauth|auth|wishlist|licenses|addtocart|addfreelicense|activate|registerkey|profile)\z",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) return null;
            parts[i] = s;
        }
        int n = parts.Length;
        switch (parts[0])
        {
            case "search": case "specials": return n == 1 ? parts[0] : null;
            case "app": case "sub": case "bundle":
                return (n == 2 || n == 3) && Number(parts[1]) ? parts[0]+"/"+uint.Parse(parts[1]) : null;
            case "tags":
                if (n != 3 || !Regex.IsMatch(parts[1], @"^[a-zA-Z]{2,16}(-[a-zA-Z]{2,8})?$")) return null;
                break;
            case "genre": case "sale": case "category":
                if (n != 2) return null;
                break;
            case "charts":
                if (n > 3 || (n > 1 && !Regex.IsMatch(parts[1], "^(topselling|mostplayed|newreleases|topnewreleases|gamepad|steamdeck|weekly)$")) ||
                    (n == 3 && !Regex.IsMatch(parts[2], "^([a-zA-Z]{2}|[0-9]{4}-[0-9]{2}-[0-9]{2})$"))) return null;
                break;
            default: return null;
        }
        return string.Join("/", parts);
    }

    static bool SafeValue(string value) =>
        value.Length <= 512 && !Unsafe.IsMatch(value) &&
        Regex.IsMatch(value, @"\A[\p{L}\p{N}\p{M} _.,!~'()+:&-]*\z") &&
        !Regex.IsMatch(value, @"[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}");

    public static string Rewrite(string url, out string identity)
    {
        identity = null;
        if (url == null || url.Length > 4096 || !url.StartsWith(Home, StringComparison.Ordinal) ||
            Regex.IsMatch(url, @"[\s\p{C}""\\<>]|%(?![0-9a-fA-F]{2})")) return null;
        int hash = url.IndexOf('#');
        string fragment = hash < 0 ? "" : url.Substring(hash);
        if (hash >= 0)
        {
            string anchor = Uri.UnescapeDataString(fragment.Substring(1));
            if (Unsafe.IsMatch(anchor) || !Regex.IsMatch(anchor, @"\A[\p{L}\p{M}\p{N}_.? +~-]{0,128}\z")) return null;
        }
        string body = hash < 0 ? url : url.Substring(0,hash);
        int q = body.IndexOf('?');
        string path = q < 0 ? body : body.Substring(0,q);
        string route = Route(path.Substring(Home.Length));
        if (route == null) return null;
        var fields = new List<string>();
        var filters = new List<string>();
        bool marked = false;
        if (q >= 0 && q+1 < body.Length)
        {
            foreach (string pair in body.Substring(q+1).Split('&'))
            {
                int eq = pair.IndexOf('=');
                string key = Uri.UnescapeDataString(eq < 0 ? pair : pair.Substring(0,eq));
                string raw = eq < 0 ? "" : pair.Substring(eq+1);
                string value = Uri.UnescapeDataString(raw.Replace("+"," "));
                if (!SafeValue(value) || (value.Contains("&") && key != "term")) return null;
                if (key.Equals("_cdn", StringComparison.OrdinalIgnoreCase))
                {
                    if (!marked) fields.Add(key == "_cdn" && value == "akamai" ? pair : Marker);
                    marked = true;
                    continue;
                }
                if (!Keys.Contains(key) || Regex.IsMatch(value, @"(?i)^[a-f0-9]{32,}$")) return null;
                fields.Add(pair);
                if (key != "snr" && key != "displayterm" && key != "ndl" && key != "l" &&
                    key != "cc" && !key.StartsWith("utm_",StringComparison.Ordinal))
                    filters.Add(key+"="+Uri.EscapeDataString(value));
            }
        }
        if (!marked) fields.Add(Marker);
        filters.Sort(StringComparer.Ordinal);
        if (route == "search" && filters.Count == 1 && filters[0] == "specials=1")
        {
            route = "specials";
            filters.Clear();
        }
        identity = route;
        if (route == "search" || route == "specials" || route.StartsWith("charts/", StringComparison.Ordinal))
            identity += "?" + string.Join("&",filters);
        return path + "?" + string.Join("&",fields) + fragment;
    }

    public static string FromInput(string input)
    {
        if (string.IsNullOrWhiteSpace(input) || input.Length > 2048 || Regex.IsMatch(input, @"\p{C}")) return null;
        string text = input.Trim();
        if (text.StartsWith(Home, StringComparison.Ordinal)) return Rewrite(text,out _);
        if (Regex.IsMatch(text, @"^[0-9]+$"))
            return Number(text) ? Rewrite(Home+"app/"+text+"/",out _) : null;
        if (text.Length > 160 || !SafeValue(text) || !Regex.IsMatch(text, @"[\p{L}\p{N}]") ||
            Regex.IsMatch(text, @"\w\.[a-zA-Z]{2,}\b|^[a-zA-Z]+:\S")) return null;
        return Rewrite(Home+"search/?term="+Uri.EscapeDataString(text),out _);
    }
}

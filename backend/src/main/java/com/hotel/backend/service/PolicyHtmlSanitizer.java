package com.hotel.backend.service;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Strict allowlist sanitizer for Notion-style rich-text policy HTML.
 * Strips scripts, styles, event handlers, and unsafe attributes while preserving
 * safe block text alignment (left/center/right/justify) and indentation.
 */
public final class PolicyHtmlSanitizer {

    private static final Set<String> ALLOWED_TAGS = Set.of(
            "h1", "h2", "h3", "p", "div", "blockquote", "br",
            "ul", "ol", "li",
            "b", "strong", "i", "em", "u"
    );

    private static final Set<String> ALIGNABLE_TAGS = Set.of(
            "h1", "h2", "h3", "p", "div", "blockquote", "li", "ul", "ol"
    );

    private static final Set<String> ALLOWED_ALIGNS = Set.of("left", "center", "right", "justify");

    private static final Pattern BLOCKED_ELEMENTS = Pattern.compile(
            "(?is)<(script|style|iframe|object|embed|svg|math|form|textarea|select|button)[^>]*>.*?</\\1>"
    );
    private static final Pattern HTML_TAG = Pattern.compile("<(/?)([a-zA-Z0-9]+)([^>]*)>");
    private static final Pattern HTML_COMMENT = Pattern.compile("(?s)<!--.*?-->");
    private static final Pattern STYLE_ATTR = Pattern.compile("(?i)\\bstyle\\s*=\\s*([\"'])(.*?)\\1");
    private static final Pattern ALIGN_ATTR = Pattern.compile("(?i)\\balign\\s*=\\s*([\"']?)([a-z]+)\\1");
    private static final Pattern TEXT_ALIGN_DECL = Pattern.compile("(?i)\\btext-align\\s*:\\s*([a-z]+)");
    private static final Pattern INDENT_DECL = Pattern.compile("(?i)\\b(margin-left|padding-left)\\s*:\\s*([0-9]{1,3}(?:\\.[0-9]+)?)(px|rem|em)\\b");

    private PolicyHtmlSanitizer() {}

    public static String sanitize(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String cleaned = HTML_COMMENT.matcher(raw).replaceAll("");
        cleaned = BLOCKED_ELEMENTS.matcher(cleaned).replaceAll("");

        Matcher matcher = HTML_TAG.matcher(cleaned);
        StringBuilder out = new StringBuilder();
        while (matcher.find()) {
            String closing = matcher.group(1);
            String tag = matcher.group(2).toLowerCase(Locale.ROOT);
            String attrs = matcher.group(3) != null ? matcher.group(3) : "";
            if (ALLOWED_TAGS.contains(tag)) {
                if ("br".equals(tag)) {
                    matcher.appendReplacement(out, "<br/>");
                } else if (closing.isEmpty() && ALIGNABLE_TAGS.contains(tag)) {
                    String safeStyle = extractSafeStyle(attrs);
                    String openTag = safeStyle.isEmpty()
                            ? "<" + tag + ">"
                            : "<" + tag + " style=\"" + safeStyle + "\">";
                    matcher.appendReplacement(out, Matcher.quoteReplacement(openTag));
                } else {
                    matcher.appendReplacement(out, "<" + closing + tag + ">");
                }
            } else {
                matcher.appendReplacement(out, "");
            }
        }
        matcher.appendTail(out);
        return out.toString().trim();
    }

    private static String extractSafeStyle(String attrs) {
        if (attrs == null || attrs.isBlank()) return "";
        String textAlign = null;
        String indentProp = null;
        String indentVal = null;

        Matcher styleMatcher = STYLE_ATTR.matcher(attrs);
        if (styleMatcher.find()) {
            String styleRaw = styleMatcher.group(2);
            Matcher alignMatcher = TEXT_ALIGN_DECL.matcher(styleRaw);
            if (alignMatcher.find()) {
                String candidate = alignMatcher.group(1).toLowerCase(Locale.ROOT);
                if (ALLOWED_ALIGNS.contains(candidate)) {
                    textAlign = candidate;
                }
            }
            Matcher indentMatcher = INDENT_DECL.matcher(styleRaw);
            if (indentMatcher.find()) {
                double num = Double.parseDouble(indentMatcher.group(2));
                String unit = indentMatcher.group(3).toLowerCase(Locale.ROOT);
                double max = "px".equals(unit) ? 240.0 : 15.0;
                if (num > 0 && num <= max) {
                    indentProp = indentMatcher.group(1).toLowerCase(Locale.ROOT);
                    indentVal = indentMatcher.group(2) + unit;
                }
            }
        }

        if (textAlign == null) {
            Matcher alignAttrMatcher = ALIGN_ATTR.matcher(attrs);
            if (alignAttrMatcher.find()) {
                String candidate = alignAttrMatcher.group(2).toLowerCase(Locale.ROOT);
                if (ALLOWED_ALIGNS.contains(candidate)) {
                    textAlign = candidate;
                }
            }
        }

        StringBuilder styleOut = new StringBuilder();
        if (textAlign != null) {
            styleOut.append("text-align: ").append(textAlign).append(";");
        }
        if (indentProp != null && indentVal != null) {
            if (!styleOut.isEmpty()) styleOut.append(" ");
            styleOut.append(indentProp).append(": ").append(indentVal).append(";");
        }
        return styleOut.toString();
    }
}

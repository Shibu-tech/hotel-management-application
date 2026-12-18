package com.hotel.backend.service;

import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Strict allowlist sanitizer for Notion-style rich-text policy HTML.
 * Strips scripts, styles, event handlers, and all element attributes.
 */
public final class PolicyHtmlSanitizer {

    private static final Set<String> ALLOWED_TAGS = Set.of(
            "h1", "h2", "h3", "p", "div", "br",
            "ul", "ol", "li",
            "b", "strong", "i", "em", "u"
    );

    private static final Pattern BLOCKED_ELEMENTS = Pattern.compile(
            "(?is)<(script|style|iframe|object|embed|svg|math|form|textarea|select|button)[^>]*>.*?</\\1>"
    );
    private static final Pattern HTML_TAG = Pattern.compile("<(/?)([a-zA-Z0-9]+)([^>]*)>");
    private static final Pattern HTML_COMMENT = Pattern.compile("(?s)<!--.*?-->");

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
            String tag = matcher.group(2).toLowerCase();
            if (ALLOWED_TAGS.contains(tag)) {
                if ("br".equals(tag)) {
                    matcher.appendReplacement(out, "<br/>");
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
}

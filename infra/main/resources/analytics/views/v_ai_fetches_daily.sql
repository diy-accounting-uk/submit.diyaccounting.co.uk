-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
-- Copyright (C) 2006-2026 DIY Accounting Limited

-- Requests each day to Submit's own distributions by the AI and search agent that the user
-- agent names, with a path and a verified flag. An agent's name is not proof of who fetched.
-- verified is true when the request's address is inside a range that the agent's vendor
-- publishes for that agent, read from ai_vendor_ranges, which aiVendorRangesPull.js refreshes
-- each day. Before its first run the table is empty and every row is verified false.
-- Googlebot and bingbot publish no list read here, so their verified is always false. Our own
-- tests and Claude Code sessions are claude-code or other and are false.
-- An address that does not parse is not verified, so one malformed log row cannot fail a query.
-- c_ip is personal data. It is read only inside the range test, whose output is a boolean,
-- and the view never selects it or a hash of it.
CREATE OR REPLACE VIEW v_ai_fetches_daily AS
WITH requests AS (
  SELECT date,
         cs_uri_stem AS path,
         c_ip,
         lower(coalesce(try(url_decode(cs_user_agent)), cs_user_agent)) AS ua
  FROM   cloudfront_requests
),
named AS (
  SELECT date, path, c_ip,
         CASE
           WHEN ua LIKE '%claude-code%' THEN 'claude-code'
           WHEN ua LIKE '%oai-searchbot%' THEN 'OAI-SearchBot'
           WHEN ua LIKE '%chatgpt-user%' THEN 'ChatGPT-User'
           WHEN ua LIKE '%gptbot%' THEN 'GPTBot'
           WHEN ua LIKE '%claude-searchbot%' THEN 'Claude-SearchBot'
           WHEN ua LIKE '%claude-user%' THEN 'Claude-User'
           WHEN ua LIKE '%claudebot%' THEN 'ClaudeBot'
           WHEN ua LIKE '%perplexitybot%' THEN 'PerplexityBot'
           WHEN ua LIKE '%perplexity-user%' THEN 'Perplexity-User'
           WHEN ua LIKE '%bingbot%' THEN 'bingbot'
           WHEN ua LIKE '%googlebot%' THEN 'Googlebot'
           ELSE 'other'
         END AS agent
  FROM   requests
),
checked AS (
  SELECT n.date, n.agent, n.path,
         EXISTS (
           SELECT 1
           FROM   ai_vendor_ranges r
           WHERE  r.agent = n.agent
             AND  contains(r.cidr, try_cast(n.c_ip AS IPADDRESS))
         ) AS verified
  FROM   named n
)
SELECT CAST(date_parse(date, '%Y-%m-%d') AS date) AS day,
       agent,
       path,
       verified,
       count(*) AS requests
FROM   checked
GROUP  BY 1, 2, 3, 4

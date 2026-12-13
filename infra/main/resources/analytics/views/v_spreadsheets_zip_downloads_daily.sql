-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
-- Copyright (C) 2006-2026 DIY Accounting Limited

-- How many spreadsheet packages were downloaded each day, by package and year end?
--
-- spreadsheets_zip_downloads holds the spreadsheets site's successful GET requests under /zips/ by
-- UTC day, file name, caller class (browser or automated) and referrer class (submit for a Submit
-- page's link, Resident Pro's downloads; other for the rest), pulled from that site's CloudFront log
-- by spreadsheetsDownloadsPull.js. A generated Company package makes no /zips/ request: each one is a
-- successful call to Submit's /api/v1/public/company-register from a spreadsheets page, counted from
-- Submit's own cloudfront_requests with the file name 'GB Accounts Company (generated)'.
--
-- The file name gives the package and the year end, for example
-- 'GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip': package Company, year end 2026-03-31. A
-- name that matches no package, such as '(not set)', reads '(not set)' for both.
CREATE OR REPLACE VIEW v_spreadsheets_zip_downloads_daily AS
WITH zip_downloads AS (
  SELECT CAST(date_parse(day, '%Y-%m-%d') AS date) AS day,
         file_name,
         caller_class,
         referrer_class,
         sum(downloads) AS downloads
  FROM   spreadsheets_zip_downloads
  GROUP  BY 1, 2, 3, 4),
generated_downloads AS (
  SELECT CAST(date_parse(date, '%Y-%m-%d') AS date) AS day,
         'GB Accounts Company (generated)' AS file_name,
         CASE
           WHEN regexp_like(lower(url_decode(cs_user_agent)), 'bot|crawl|spider|slurp|curl|wget|python|headless|playwright|probe|monitor') THEN 'automated'
           ELSE 'browser'
         END AS caller_class,
         'other' AS referrer_class,
         count(*) AS downloads
  FROM   cloudfront_requests
  WHERE  cs_uri_stem = '/api/v1/public/company-register'
    AND  sc_status = '200'
    AND  url_decode(cs_referer) LIKE 'https://spreadsheets.diyaccounting.co.uk/%'
  GROUP  BY 1, 2, 3, 4),
downloads AS (
  SELECT day, file_name, caller_class, referrer_class, downloads FROM zip_downloads
  UNION ALL
  SELECT day, file_name, caller_class, referrer_class, downloads FROM generated_downloads)
SELECT day,
       file_name,
       CASE
         WHEN regexp_like(file_name, '^GB Accounts Basic Sole Trader') THEN 'Basic Sole Trader'
         WHEN regexp_like(file_name, '^GB Accounts Self Employed') THEN 'Self Employed'
         WHEN regexp_like(file_name, '^GB Accounts Company') THEN 'Company'
         WHEN regexp_like(file_name, '^GB Accounts Taxi Driver') THEN 'Taxi Driver'
         WHEN regexp_like(file_name, '^GB Accounts Payslip') THEN 'Payslip'
         ELSE '(not set)'
       END AS package,
       coalesce(regexp_extract(file_name, '(\d{4}-\d{2}-\d{2})', 1), '(not set)') AS year_end,
       caller_class,
       referrer_class,
       downloads
FROM   downloads

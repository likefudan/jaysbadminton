// Written by scripts/group-migrations.mjs: run it after adding a migration.
import d0001 from "../../migrations-directory/0001_directory.sql";
import d0002 from "../../migrations-directory/0002_reviewers.sql";
import d0003 from "../../migrations-directory/0003_suspend.sql";
import d0004 from "../../migrations-directory/0004_jobs.sql";
import d0005 from "../../migrations-directory/0005_telegram_chats.sql";
import d0006 from "../../migrations-directory/0006_icon.sql";
import d0007 from "../../migrations-directory/0007_old_host.sql";
import d0008 from "../../migrations-directory/0008_manage.sql";
import d0009 from "../../migrations-directory/0009_figures.sql";
import d0010 from "../../migrations-directory/0010_site_settings.sql";
import d0011 from "../../migrations-directory/0011_site_admins.sql";
import d0012 from "../../migrations-directory/0012_one_step.sql";
import d0013 from "../../migrations-directory/0013_account_look.sql";
import d0014 from "../../migrations-directory/0014_manage_pins.sql";
import d0015 from "../../migrations-directory/0015_account_lang.sql";
import d0016 from "../../migrations-directory/0016_time_zone.sql";
import d0017 from "../../migrations-directory/0017_group_end.sql";
import d0018 from "../../migrations-directory/0018_account_told.sql";
import d0019 from "../../migrations-directory/0019_terms_version.sql";
import d0020 from "../../migrations-directory/0020_no_unpaid_figure.sql";
import d0021 from "../../migrations-directory/0021_announce_to.sql";
import d0022 from "../../migrations-directory/0022_own_group_color.sql";
import d0023 from "../../migrations-directory/0023_account_logins.sql";
import d0024 from "../../migrations-directory/0024_invite_codes.sql";
import d0025 from "../../migrations-directory/0025_event_shares.sql";
import d0026 from "../../migrations-directory/0026_left_group.sql";
import d0027 from "../../migrations-directory/0027_address_checks.sql";
import d0028 from "../../migrations-directory/0028_group_tag.sql";
import d0029 from "../../migrations-directory/0029_forget_own_group_color.sql";
import d0030 from "../../migrations-directory/0030_account_avatar.sql";
import d0031 from "../../migrations-directory/0031_device_counts.sql";
import d0032 from "../../migrations-directory/0032_device_ran.sql";
import d0033 from "../../migrations-directory/0033_venue_maps.sql";
import d0034 from "../../migrations-directory/0034_venue_maps_again.sql";
import d0035 from "../../migrations-directory/0035_venue_maps_wider.sql";
import d0036 from "../../migrations-directory/0036_venue_maps_on_top.sql";
import m0001 from "../../migrations/0001_initial.sql";
import m0002 from "../../migrations/0002_admin_auth.sql";
import m0003 from "../../migrations/0003_inbound_reason.sql";
import m0004 from "../../migrations/0004_payment_receipts.sql";
import m0005 from "../../migrations/0005_venue_address.sql";
import m0006 from "../../migrations/0006_member_deleted.sql";
import m0007 from "../../migrations/0007_event_title.sql";
import m0008 from "../../migrations/0008_email_log.sql";
import m0009 from "../../migrations/0009_google_auth.sql";
import m0010 from "../../migrations/0010_google_profile.sql";
import m0011 from "../../migrations/0011_release_deleted_google.sql";
import m0012 from "../../migrations/0012_member_profile.sql";
import m0013 from "../../migrations/0013_release_deleted_usernames.sql";
import m0014 from "../../migrations/0014_member_application.sql";
import m0015 from "../../migrations/0015_application_message.sql";
import m0016 from "../../migrations/0016_member_link_email.sql";
import m0017 from "../../migrations/0017_member_indexes.sql";
import m0018 from "../../migrations/0018_net_paid.sql";
import m0019 from "../../migrations/0019_deleted_events.sql";
import m0020 from "../../migrations/0020_inbound_trash.sql";
import m0021 from "../../migrations/0021_event_number.sql";
import m0022 from "../../migrations/0022_receipt_source.sql";
import m0023 from "../../migrations/0023_multi_admin.sql";
import m0024 from "../../migrations/0024_email_log_payee.sql";
import m0025 from "../../migrations/0025_push.sql";
import m0026 from "../../migrations/0026_event_notes.sql";
import m0027 from "../../migrations/0027_payment_diagnostics.sql";
import m0028 from "../../migrations/0028_group_audit.sql";
import m0029 from "../../migrations/0029_exact_split.sql";
import m0030 from "../../migrations/0030_court_queue.sql";
import m0031 from "../../migrations/0031_venue_queue.sql";
import m0032 from "../../migrations/0032_queue_photos.sql";
import m0033 from "../../migrations/0033_booked_courts.sql";
import m0034 from "../../migrations/0034_telegram_lang.sql";
import m0035 from "../../migrations/0035_release_notices.sql";
import m0036 from "../../migrations/0036_calories.sql";
import m0037 from "../../migrations/0037_calorie_shortcut_version.sql";
import m0038 from "../../migrations/0038_registration_paid_by.sql";
import m0039 from "../../migrations/0039_ai_usage.sql";
import m0040 from "../../migrations/0040_drop_google_member_links.sql";
import m0041 from "../../migrations/0041_event_no_deadline.sql";
import m0042 from "../../migrations/0042_no_fee.sql";
import m0043 from "../../migrations/0043_settle_deadline.sql";
import m0044 from "../../migrations/0044_stay_times.sql";
import m0045 from "../../migrations/0045_queue_credits.sql";
import m0046 from "../../migrations/0046_avatars.sql";
import m0047 from "../../migrations/0047_likes.sql";
import m0048 from "../../migrations/0048_extra_spend.sql";
import m0049 from "../../migrations/0049_queue_photos_no_image.sql";
import m0050 from "../../migrations/0050_court_maps.sql";
import m0051 from "../../migrations/0051_court_map_photos.sql";
import m0052 from "../../migrations/0052_court_map_photo_jobs.sql";
import m0053 from "../../migrations/0053_lotteries.sql";
import m0054 from "../../migrations/0054_lottery_excluded.sql";
import m0055 from "../../migrations/0055_lottery_optouts.sql";
import m0056 from "../../migrations/0056_matches.sql";
import m0057 from "../../migrations/0057_board_optouts.sql";
import m0058 from "../../migrations/0058_apple_sign_in.sql";
import m0059 from "../../migrations/0059_apple_tokens.sql";
import m0060 from "../../migrations/0060_push_old_address.sql";
import m0061 from "../../migrations/0061_less_kept.sql";
import m0062 from "../../migrations/0062_signup_wishes.sql";
import m0063 from "../../migrations/0063_left.sql";
import m0064 from "../../migrations/0064_push_address.sql";
import m0065 from "../../migrations/0065_put_away.sql";
import m0066 from "../../migrations/0066_telegram_moves.sql";
import m0067 from "../../migrations/0067_event_devices.sql";
import m0068 from "../../migrations/0068_push_off.sql";
import m0069 from "../../migrations/0069_tournament.sql";
import m0070 from "../../migrations/0070_entry_fee.sql";
import m0071 from "../../migrations/0071_match_ended.sql";
import m0072 from "../../migrations/0072_like_titles.sql";
import m0073 from "../../migrations/0073_notices.sql";

export type Migration = [name: string, sql: string];

export const MIGRATIONS: Migration[] = [
  ["0001_initial.sql", m0001],
  ["0002_admin_auth.sql", m0002],
  ["0003_inbound_reason.sql", m0003],
  ["0004_payment_receipts.sql", m0004],
  ["0005_venue_address.sql", m0005],
  ["0006_member_deleted.sql", m0006],
  ["0007_event_title.sql", m0007],
  ["0008_email_log.sql", m0008],
  ["0009_google_auth.sql", m0009],
  ["0010_google_profile.sql", m0010],
  ["0011_release_deleted_google.sql", m0011],
  ["0012_member_profile.sql", m0012],
  ["0013_release_deleted_usernames.sql", m0013],
  ["0014_member_application.sql", m0014],
  ["0015_application_message.sql", m0015],
  ["0016_member_link_email.sql", m0016],
  ["0017_member_indexes.sql", m0017],
  ["0018_net_paid.sql", m0018],
  ["0019_deleted_events.sql", m0019],
  ["0020_inbound_trash.sql", m0020],
  ["0021_event_number.sql", m0021],
  ["0022_receipt_source.sql", m0022],
  ["0023_multi_admin.sql", m0023],
  ["0024_email_log_payee.sql", m0024],
  ["0025_push.sql", m0025],
  ["0026_event_notes.sql", m0026],
  ["0027_payment_diagnostics.sql", m0027],
  ["0028_group_audit.sql", m0028],
  ["0029_exact_split.sql", m0029],
  ["0030_court_queue.sql", m0030],
  ["0031_venue_queue.sql", m0031],
  ["0032_queue_photos.sql", m0032],
  ["0033_booked_courts.sql", m0033],
  ["0034_telegram_lang.sql", m0034],
  ["0035_release_notices.sql", m0035],
  ["0036_calories.sql", m0036],
  ["0037_calorie_shortcut_version.sql", m0037],
  ["0038_registration_paid_by.sql", m0038],
  ["0039_ai_usage.sql", m0039],
  ["0040_drop_google_member_links.sql", m0040],
  ["0041_event_no_deadline.sql", m0041],
  ["0042_no_fee.sql", m0042],
  ["0043_settle_deadline.sql", m0043],
  ["0044_stay_times.sql", m0044],
  ["0045_queue_credits.sql", m0045],
  ["0046_avatars.sql", m0046],
  ["0047_likes.sql", m0047],
  ["0048_extra_spend.sql", m0048],
  ["0049_queue_photos_no_image.sql", m0049],
  ["0050_court_maps.sql", m0050],
  ["0051_court_map_photos.sql", m0051],
  ["0052_court_map_photo_jobs.sql", m0052],
  ["0053_lotteries.sql", m0053],
  ["0054_lottery_excluded.sql", m0054],
  ["0055_lottery_optouts.sql", m0055],
  ["0056_matches.sql", m0056],
  ["0057_board_optouts.sql", m0057],
  ["0058_apple_sign_in.sql", m0058],
  ["0059_apple_tokens.sql", m0059],
  ["0060_push_old_address.sql", m0060],
  ["0061_less_kept.sql", m0061],
  ["0062_signup_wishes.sql", m0062],
  ["0063_left.sql", m0063],
  ["0064_push_address.sql", m0064],
  ["0065_put_away.sql", m0065],
  ["0066_telegram_moves.sql", m0066],
  ["0067_event_devices.sql", m0067],
  ["0068_push_off.sql", m0068],
  ["0069_tournament.sql", m0069],
  ["0070_entry_fee.sql", m0070],
  ["0071_match_ended.sql", m0071],
  ["0072_like_titles.sql", m0072],
  ["0073_notices.sql", m0073],
];

export const DIRECTORY_MIGRATIONS: Migration[] = [
  ["0001_directory.sql", d0001],
  ["0002_reviewers.sql", d0002],
  ["0003_suspend.sql", d0003],
  ["0004_jobs.sql", d0004],
  ["0005_telegram_chats.sql", d0005],
  ["0006_icon.sql", d0006],
  ["0007_old_host.sql", d0007],
  ["0008_manage.sql", d0008],
  ["0009_figures.sql", d0009],
  ["0010_site_settings.sql", d0010],
  ["0011_site_admins.sql", d0011],
  ["0012_one_step.sql", d0012],
  ["0013_account_look.sql", d0013],
  ["0014_manage_pins.sql", d0014],
  ["0015_account_lang.sql", d0015],
  ["0016_time_zone.sql", d0016],
  ["0017_group_end.sql", d0017],
  ["0018_account_told.sql", d0018],
  ["0019_terms_version.sql", d0019],
  ["0020_no_unpaid_figure.sql", d0020],
  ["0021_announce_to.sql", d0021],
  ["0022_own_group_color.sql", d0022],
  ["0023_account_logins.sql", d0023],
  ["0024_invite_codes.sql", d0024],
  ["0025_event_shares.sql", d0025],
  ["0026_left_group.sql", d0026],
  ["0027_address_checks.sql", d0027],
  ["0028_group_tag.sql", d0028],
  ["0029_forget_own_group_color.sql", d0029],
  ["0030_account_avatar.sql", d0030],
  ["0031_device_counts.sql", d0031],
  ["0032_device_ran.sql", d0032],
  ["0033_venue_maps.sql", d0033],
  ["0034_venue_maps_again.sql", d0034],
  ["0035_venue_maps_wider.sql", d0035],
  ["0036_venue_maps_on_top.sql", d0036],
];

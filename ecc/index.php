<?php
header('X-Robots-Tag: noindex, nofollow, noarchive', true);
require __DIR__ . '/app/content.php';
$topics = eccLoadTopics();
// Subset cards are already included in the combined deck under their parent.
$deckTopics = array_filter($topics, fn($t) => !isset($t['subsetOf']));
// Content hashes refresh the entire offline snapshot after any deployed app change.
$offlineFiles = array_merge([__FILE__, __DIR__.'/manifest.json', __DIR__.'/service-worker.js', __DIR__.'/offline-resources.php'], glob(__DIR__.'/assets/*'), glob(__DIR__.'/content/*.json'), glob(__DIR__.'/app/*.php'));
$offlineVersion = hash('sha256', implode('', array_map('hash_file', array_fill(0, count($offlineFiles), 'sha256'), $offlineFiles)));
$view = is_string($_GET['view'] ?? null) ? $_GET['view'] : 'library';
// Keep existing Home bookmarks pointed at the consolidated library.
if ($view === 'home') $view = 'library';
// Keep saved quiz URLs useful while quizzes are hidden.
if ($view === 'quiz') $view = 'cards';
$slug = is_string($_GET['topic'] ?? null) ? $_GET['topic'] : '';
$topic = $topics[$slug] ?? null;
$missing = !in_array($view, ['library', 'topic', 'cards', 'quiz'], true) || ($view === 'topic' && !$topic) || ($slug !== '' && !$topic);
if ($missing) http_response_code(404);
$title = $missing ? 'Topic not found' : ($view === 'topic' ? $topic['title'] : ['library'=>'Reference library','cards'=>'Flashcards','quiz'=>'Practice quiz'][$view]);
function eccCondensedExit(array $item): array {
    $label = preg_replace('/^Exit (?=\d)/', '', $item['label']);
    if ($label === 'Weigh Station') return ['weigh station', null];

    $destination = $item['text'];
    if (preg_match('/^RT\s+(\d+[A-Z]?)\b/i', $destination, $route)) {
        $destination = $route[1];
    } elseif (preg_match('/^((?:I|N|S|E|W)\d+(?: (?:North and South|East|West|North|South|Spur))?)\b/i', $destination, $route)) {
        $destination = $route[1];
    } elseif (preg_match('/\bto ((?:NB|SB|EB|WB) \d+[A-Z]?)$/i', $destination, $route)) {
        $destination = $route[1];
    }
    return [$label, $destination];
}

function eccStationCommunity(array $section): string {
    foreach ($section['items'] ?? [] as $item) {
        if (strcasecmp(trim($item['label']), 'Community') === 0) return $item['text'];
    }
    return '';
}

function eccLink(string $view, string $slug = ''): string { return './?' . http_build_query(array_filter(['view'=>$view, 'topic'=>$slug])); }
?>
<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#172b4d">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="description" content="ECC dispatcher study references and flashcards.">
<link rel="manifest" href="manifest.json">
<link rel="apple-touch-icon" href="assets/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="ECC">
<script src="assets/pwa.js" data-version="<?= $offlineVersion ?>" defer></script>
<title><?= eccEscape($title) ?> · ECC</title><link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/style.css?v=<?= filemtime(__DIR__.'/assets/style.css') ?>">
<?php if ($view === 'topic' && !$missing && in_array($slug, ['phonetic-alphabet', 'phonetic-alphabet-police'], true)): ?>
<script src="assets/alphabet-audio.js?v=<?= filemtime(__DIR__.'/assets/alphabet-audio.js') ?>" defer></script>
<?php endif; ?>
<script src="assets/study.js?v=<?= filemtime(__DIR__.'/assets/study.js') ?>" defer></script></head><body>
<a class="skip" href="#main">Skip to content</a>
<main id="main" tabindex="-1"<?= in_array($view, ['cards', 'quiz'], true) ? ' class="study-page"' : ($view === 'topic' && !$missing ? ' class="topic-page"' : '') ?>>
<div class="page-heading<?= $view === 'topic' ? ' topic-page-heading' : ($view === 'library' ? ' library-page-heading' : '') ?>"><div class="page-title-row"><h1 id="page-title"><?= eccEscape($title) ?></h1><?php if ($view === 'library'): ?><span class="topic-count"><?= count($topics) ?> <?= count($topics) === 1 ? 'topic' : 'topics' ?></span><?php endif; ?></div></div>
<?php if ($missing): ?>
<section class="panel"><h2>We couldn’t find that topic.</h2><p>It may have been moved or isn’t published yet.</p><a class="button" href="<?= eccLink('library') ?>">Open the library</a></section>
<?php elseif ($view === 'library'): ?>
<div id="resume-cards" hidden><a class="button" href="<?= eccLink('cards') ?>">Resume flashcards</a></div>
<section aria-labelledby="page-title">
<?php
$query = '';
$shown = 0;
?>
<div class="topic-list">
<?php foreach ($topics as $t):
$searchText = $t['title'].' '.($t['summary'] ?? '').' '.$t['category'];
foreach ($t['sections'] as $s) { $searchText .= ' '.$s['heading'].' '.($s['text'] ?? ''); foreach ($s['items'] ?? [] as $item) $searchText .= ' '.$item['label'].' '.$item['text']; }
$match = $query === '' || stripos($searchText, $query) !== false; if ($match) $shown++;
?>
<a class="topic-row" href="<?= eccLink('topic', $t['slug']) ?>" data-search="<?= eccEscape($searchText) ?>" <?= !$match ? 'hidden' : '' ?>><div><h4><?= eccEscape($t['title']) ?></h4></div><span aria-hidden="true">→</span></a>
<?php endforeach; ?></div>
<p id="empty-search" class="notice" <?= $shown ? 'hidden' : '' ?>><?= $topics ? 'No matching topics. Try another word or clear your search.' : 'Your library is ready for its first topic.' ?></p></section>
<?php elseif ($view === 'topic'): ?>
<a class="back-link" href="<?= eccLink('library') ?>">← All references</a>
<?php
$requestedStationGroup = ($slug === 'fire-stations' && is_string($_GET['group'] ?? null)) ? $_GET['group'] : 'station';
if ($requestedStationGroup !== 'city' && ($_GET['city'] ?? '0') === '1') $requestedStationGroup = 'city';
$stationGroup = in_array($requestedStationGroup, ['station', 'city', 'battalion'], true) ? $requestedStationGroup : 'station';
$highwayCompact = $slug === 'highway-exits' && ($_GET['compact'] ?? '') === '1';
$referenceSections = $topic['sections'];
if ($slug === 'fire-stations') {
    if ($stationGroup === 'city') usort($referenceSections, fn($a, $b) => strnatcasecmp(eccStationCommunity($a), eccStationCommunity($b)) ?: strnatcasecmp($a['heading'], $b['heading']));
    elseif ($stationGroup === 'battalion') usort($referenceSections, fn($a, $b) => strcmp($a['battalion'], $b['battalion']) ?: strnatcasecmp($a['heading'], $b['heading']));
    else usort($referenceSections, fn($a, $b) => strnatcasecmp($a['heading'], $b['heading']));
}
?>
<?php if ($slug === 'fire-stations'): ?>
<form class="station-group-form scope-form" action="./" method="get">
<input type="hidden" name="view" value="topic"><input type="hidden" name="topic" value="fire-stations">
<label class="visually-hidden" for="station-group">Display order</label><div class="search-row"><select id="station-group" name="group"><option value="station" <?= $stationGroup === 'station' ? 'selected' : '' ?>>By station number</option><option value="city" <?= $stationGroup === 'city' ? 'selected' : '' ?>>By city</option><option value="battalion" <?= $stationGroup === 'battalion' ? 'selected' : '' ?>>By battalion</option></select></div>
<noscript><button class="button" type="submit">Apply options</button></noscript>
</form>
<?php endif; ?>
<div class="topic-actions" role="group" aria-label="Study actions">
<?php if (in_array($slug, ['phonetic-alphabet', 'phonetic-alphabet-police'], true)): ?>
<button class="button" id="alphabet-read" type="button" hidden>Play alphabet</button>
<?php endif; ?>
<a class="button" href="<?= eccLink('cards', $slug) ?>">Flashcards · <?= count($topic['flashcards']) ?></a>
<?php if ($slug === 'highway-exits'): ?>
<a class="button" href="<?= eccLink('topic', $slug) ?><?= $highwayCompact ? '' : '&amp;compact=1' ?>"><?= $highwayCompact ? 'Full version' : 'Condensed version' ?></a>
<?php endif; ?>
<?php if (in_array($slug, ['phonetic-alphabet', 'phonetic-alphabet-police'], true)): ?>
<span id="alphabet-audio-status" role="status"></span>
<noscript>Enable JavaScript to play the alphabet.</noscript>
<?php endif; ?>
</div>
<?php $expandStations = in_array($slug, ['battalion-2', 'battalion-chief-locations'], true); ?>
<?php if ($slug === 'fire-stations' || $expandStations): ?>
<section class="panel compact-station-panel" aria-label="Fire station list">
<ul class="compact-station-list" role="list">
<?php foreach ($referenceSections as $s):
$stationNumber = $slug === 'battalion-chief-locations' ? $s['heading'] : explode(' — ', $s['heading'], 2)[0];
$stationName = eccStationCommunity($s);
?>
<li>
<?php if ($expandStations): ?><details class="station-details"><summary><?php endif; ?>
<span class="compact-station-identity"><strong><?= eccEscape($stationNumber) ?></strong><?php if ($stationName !== ''): ?><span>— <?= eccEscape($stationName) ?></span><?php endif; ?></span>
<?php if ($expandStations): ?>
</summary>
<dl class="reference-grid">
<?php foreach ($s['items'] as $item): if ($item['label'] === 'Community') continue; ?>
<div><dt><?= eccEscape($item['label']) ?></dt><dd><?= eccEscape($item['text']) ?></dd></div>
<?php endforeach; ?>
</dl></details>
<?php else: ?>
<span class="compact-station-battalion"><?= eccEscape($s['battalion']) ?></span>
<?php endif; ?>
</li>
<?php endforeach; ?>
</ul>
</section>
<?php else: ?>
<div class="topic-layout"><article>
<?php foreach ($referenceSections as $s): ?>
<section class="panel reference-section"><h2><?= eccEscape($s['heading']) ?></h2><?php if (isset($s['text'])): ?><p><?= nl2br(eccEscape($s['text'])) ?></p><?php endif; ?><?php if ($highwayCompact && !empty($s['items'])): ?>
<ul class="condensed-exits" role="list">
<?php foreach ($s['items'] as $item): [$label, $destination] = eccCondensedExit($item); ?>
<li><strong><?= eccEscape($label) ?></strong><?php if ($destination !== null): ?> - <?= eccEscape($destination) ?><?php endif; ?></li>
<?php endforeach; ?>
</ul>
<?php elseif (isset($s['items'])): ?><dl class="reference-grid<?= in_array($slug, ['emd-chief-complaints', 'efd-chief-complaints', 'epd-chief-complaints'], true) ? ' chief-complaints-reference' : '' ?><?= in_array($slug, ['highway-exits', 'highway-additional-information', 'airport-hospital-and-other-information', 'car-numbering'], true) ? ' highway-exits-reference' : '' ?><?= in_array($slug, ['fire-apparatuses', 'cymbals', '911-ecc-abbreviations'], true) ? ' definition-reference' . ($slug === '911-ecc-abbreviations' ? ' ecc-abbreviations-reference' : '') : '' ?>"><?php foreach ($s['items'] as $item): ?><div><dt><?= eccEscape($item['label']) ?></dt><dd><?= eccEscape($item['text']) ?></dd></div><?php endforeach; ?></dl><?php endif; ?></section><?php endforeach; ?>
</article>
</div>
<?php endif; ?>
<?php else: ?>
<form class="scope-form" action="./" method="get"><input type="hidden" name="view" value="<?= eccEscape($view) ?>"><label for="scope">Study topic</label><div class="search-row"><select id="scope" name="topic"><option value="">All topics</option><?php foreach ($topics as $t): ?><option value="<?= eccEscape($t['slug']) ?>" <?= $slug === $t['slug'] ? 'selected' : '' ?>><?= eccEscape($t['title']) ?></option><?php endforeach; ?></select><button type="submit">Load</button></div></form>
<?php if ($view === 'cards' && !$topic): ?>
<details class="study-options" id="card-topics">
<summary><strong>Choose topics</strong><span id="deck-count"></span></summary>
<form class="study-options-body">
<div class="topic-buttons"><button type="button" class="button secondary" id="include-all">Select all</button><button type="button" class="button secondary" id="include-none">Clear all</button></div>
<div class="deck-list">
<?php foreach ($deckTopics as $t): if (!$t['flashcards']) continue; ?>
<label><input type="checkbox" value="<?= eccEscape($t['slug']) ?>" checked> <?= eccEscape($t['title']) ?></label>
<?php endforeach; ?>
</div>
<button class="button" type="submit">Apply topics</button>
</form>
</details>
<?php endif; ?>
<details class="study-options"><summary><strong>Study options</strong><span id="study-options-summary">Random<?= $view === 'quiz' ? ' · Multiple choice' : '' ?></span></summary><div class="study-options-body">
<?php if ($view === 'cards'): ?><fieldset class="quiz-format"><legend>Card order</legend><label><input type="radio" name="card-order" value="ordered"> In order</label><label><input type="radio" name="card-order" value="random" checked> Random</label></fieldset><?php endif; ?>
<?php if ($view === 'quiz'): ?><fieldset class="quiz-format"><legend>Question order</legend><label><input type="radio" name="quiz-order" value="ordered"> In order</label><label><input type="radio" name="quiz-order" value="random" checked> Random</label></fieldset><?php endif; ?>
<?php if ($view === 'quiz'): ?><fieldset class="quiz-format"><legend>Answer style</legend><label><input type="radio" name="quiz-format" value="multiple" checked> Multiple choice</label><label><input type="radio" name="quiz-format" value="typed"> Type answer</label></fieldset><?php endif; ?>
<fieldset class="quiz-format" id="shuffle-scope-field"><legend>Shuffle across topics</legend><label><input type="radio" name="shuffle-scope" value="all" checked> Mix all topics</label><label><input type="radio" name="shuffle-scope" value="topic"> Finish each topic</label></fieldset>
<?php if ($view === 'cards'): ?><button type="button" class="button secondary" id="reset-cards">Restart deck</button><?php endif; ?>
<button type="button" class="button" id="close-study-options">Done</button></div></details>
<p id="save-warning" class="notice" hidden>Progress couldn’t be saved on this device.</p>
<?php
// Existing sessions identify their deck by the hash of its original flashcards.
$priorDeck = array_diff_key($deckTopics, array_flip(['priority-symptoms', 'random-information']));
?>
<div id="study" data-prior-deck="<?= hash('sha256', serialize(array_column($priorDeck, 'flashcards'))) ?>" data-topic="<?= eccEscape($slug) ?>" data-deck="<?= hash('sha256', serialize(array_column($topic ? [$topic] : $deckTopics, 'flashcards'))) ?>" class="panel study-panel" data-mode="<?= eccEscape($view) ?>"></div><noscript><p class="notice">Enable JavaScript to use interactive study tools. You can still read all <a href="<?= eccLink('library') ?>">reference topics</a>.</p></noscript>
<script id="study-data" type="application/json"><?= json_encode(array_values($topic ? [$topic] : $deckTopics), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_INVALID_UTF8_SUBSTITUTE) ?></script>
<?php if ($view === 'quiz'): ?><script id="quiz-topic-pool" type="application/json"><?= json_encode(array_values($topics), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_INVALID_UTF8_SUBSTITUTE) ?></script><?php endif; ?>
<?php endif; ?>

</main><nav class="bottom-nav" aria-label="Main navigation"><?php foreach (['library'=>'Library','cards'=>'Cards'] as $key=>$label): ?><a href="<?= eccLink($key) ?>" <?= ($view === $key || ($view === 'topic' && $key === 'library')) ? 'aria-current="page"' : '' ?>><?= $label ?></a><?php endforeach; ?></nav></body></html>

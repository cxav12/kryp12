<?php
declare(strict_types=1);
function eccEscape(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function eccText($value): bool { return is_string($value) && trim($value) !== ''; }
function eccValidTopic($t): bool {
    if (!is_array($t)) return false;
    foreach (['id', 'slug', 'title', 'category', 'status'] as $key) if (!eccText($t[$key] ?? null)) return false;
    foreach (['id', 'slug'] as $key) if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $t[$key])) return false;
    if (!in_array($t['status'], ['general-reference', 'department-approved'], true)) return false;
    if (isset($t['lastReviewed'])) {
        if (!eccText($t['lastReviewed'])) return false;
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $t['lastReviewed']);
        if (!$date || $date->format('Y-m-d') !== $t['lastReviewed']) return false;
    }
    if (isset($t['summary']) && !eccText($t['summary'])) return false;
    foreach (['sections', 'flashcards', 'quiz'] as $key) if (!isset($t[$key]) || !is_array($t[$key]) || array_values($t[$key]) !== $t[$key]) return false;
    if (!$t['sections']) return false;
    if (isset($t['sources']) && (!is_array($t['sources']) || array_values($t['sources']) !== $t['sources'])) return false;
    foreach ($t['sources'] ?? [] as $s) {
        if (!is_array($s) || !eccText($s['title'] ?? null)) return false;
        if (isset($s['url']) && (!is_string($s['url']) || !filter_var($s['url'], FILTER_VALIDATE_URL) || !in_array(parse_url($s['url'], PHP_URL_SCHEME), ['http', 'https'], true))) return false;
    }
    foreach ($t['sections'] as $s) {
        if (!is_array($s) || !eccText($s['heading'] ?? null)) return false;
        if (isset($s['text']) && !eccText($s['text'])) return false;
        if (isset($s['items'])) {
            if (!is_array($s['items']) || !$s['items'] || array_values($s['items']) !== $s['items']) return false;
            foreach ($s['items'] as $item) if (!is_array($item) || !eccText($item['label'] ?? null) || !eccText($item['text'] ?? null)) return false;
        }
        if (!isset($s['text']) && !isset($s['items'])) return false;
    }
    foreach ($t['flashcards'] as $c) if (!is_array($c) || !eccText($c['question'] ?? null) || !eccText($c['answer'] ?? null)) return false;
    foreach ($t['quiz'] as $q) {
        if (!is_array($q) || !eccText($q['question'] ?? null) || !eccText($q['explanation'] ?? null) || !is_array($q['choices'] ?? null) || count($q['choices']) < 2 || array_values($q['choices']) !== $q['choices']) return false;
        foreach ($q['choices'] as $choice) if (!eccText($choice)) return false;
        if (!is_int($q['correctIndex'] ?? null) || !isset($q['choices'][$q['correctIndex']])) return false;
    }
    return true;
}
function eccLoadTopics(?string $directory = null): array {
    $topics = []; $ids = [];
    foreach (glob(($directory ?? __DIR__ . '/../content') . '/*.json') ?: [] as $file) {
        try {
            $raw = file_get_contents($file);
            if ($raw === false) throw new RuntimeException('Unreadable content');
            $t = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
            if (!eccValidTopic($t) || isset($topics[$t['slug']]) || isset($ids[$t['id']])) throw new RuntimeException('Invalid or duplicate topic');
            $topics[$t['slug']] = $t; $ids[$t['id']] = true;
        } catch (Throwable $error) { error_log('ECC: skipped ' . basename($file) . ': ' . $error->getMessage()); }
    }
    // Keep the battalion reference and its dedicated deck tied to Fire Stations.
    if (isset($topics['fire-stations']) && !isset($topics['battalion-2'])) {
        $stations = $topics['fire-stations'];
        $sections = array_values(array_filter($stations['sections'],
            fn($section) => ($section['battalion'] ?? '') === '2nd Battalion'));
        $cards = array_values(array_filter($stations['flashcards'],
            fn($card) => substr($card['answer'], -strlen(' · 2nd Battalion')) === ' · 2nd Battalion'));
        if ($sections) {
            $topics['battalion-2'] = [
                'id' => 'battalion-2', 'slug' => 'battalion-2', 'title' => 'Battalion 2',
                'category' => $stations['category'], 'status' => $stations['status'],
                'sections' => $sections, 'flashcards' => $cards, 'quiz' => [],
                'subsetOf' => 'fire-stations',
            ];
        }
    }
    if (isset($topics['fire-stations']) && !isset($topics['battalion-chief-locations'])) {
        $stations = $topics['fire-stations'];
        $locations = $chiefCards = [];
        foreach ($stations['sections'] as $station) {
            $fields = array_column($station['items'] ?? [], 'text', 'label');
            if (!preg_match('/\bBC7[0-9]{2}\b/', $fields['Additional info'] ?? '', $match)) continue;
            $chief = $match[0];
            $name = explode(' — ', $station['heading'])[0];
            $locations[$chief] = [
                'heading' => "$chief — $name",
                'items' => array_values(array_filter($station['items'], fn($item) => $item['label'] !== 'Additional info')),
            ];
            $chiefCards[$chief] = [
                'question' => "Which station houses $chief?",
                'answer' => $name . ' · ' . $fields['Community'],
            ];
        }
        if ($locations) {
            ksort($locations);
            ksort($chiefCards);
            $topics['battalion-chief-locations'] = [
                'id' => 'battalion-chief-locations', 'slug' => 'battalion-chief-locations',
                'title' => 'Battalion Chief Locations', 'category' => $stations['category'],
                'status' => $stations['status'], 'sections' => array_values($locations),
                'flashcards' => array_values($chiefCards), 'quiz' => [], 'subsetOf' => 'fire-stations',
            ];
        }
    }
    uasort($topics, function ($a, $b) { return strcasecmp($a['title'], $b['title']); });
    return $topics;
}

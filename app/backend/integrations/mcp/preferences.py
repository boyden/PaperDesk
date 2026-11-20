"""MCP preferences (PD-MCP-004): only the default translation/dictionary source, target language and selection action.

Reading never returns service URLs, keys, model settings or the data directory. Updating goes through the web's own
settings transaction (same validation and availability rules) and never runs a lookup or translation.
"""
from backend.integrations.mcp.reads import ReadError, revision
from backend.shared.errors import DomainError

PREFERENCE_FIELDS = ('translation_provider', 'translation_target', 'dictionary_provider', 'selection_action')
SELECTION_ACTIONS = ('translate', 'toolbar')


class Preferences:
    def __init__(self, *, settings, save, engines, availability, dictionary_providers):
        """settings(): stored settings; save(body): the settings save (caller holds the app lock), raising domain errors."""
        self.settings, self.save, self.engines = settings, save, engines
        self.availability, self.dictionary_providers = availability, dictionary_providers

    def read(self):
        s = self.settings()
        values = {key: s[key] for key in PREFERENCE_FIELDS}
        def option(provider, dictionary=False):
            state = self.availability(s, provider, dictionary=dictionary)
            return {'provider': provider, 'name': self.engines[provider]['name'], 'available': state['available'],
                    'remote': state['remote'], 'disabled_reason': state['disabled_reason']}
        return values | {
            'revision': revision({'settings_revision': s.get('settings_revision', ''), **values}),
            'translation_providers': [option(p) for p, engine in self.engines.items() if not engine.get('dictionary')],
            'dictionary_providers': [option(p, True) for p in self.dictionary_providers],
            'selection_actions': list(SELECTION_ACTIONS)}

    def update(self, patch, expected_revision):
        if not isinstance(patch, dict) or not patch:
            raise ReadError('VALIDATION_ERROR', 'patch must be a nonempty object.', details={'field': 'patch'})
        unknown = sorted(set(patch) - set(PREFERENCE_FIELDS))
        if unknown:
            raise ReadError('VALIDATION_ERROR', 'patch contains fields that this tool cannot change.', details={'field': 'patch', 'unsupported': unknown})
        for key, value in patch.items():
            if not isinstance(value, str) or not value:
                raise ReadError('VALIDATION_ERROR', f'{key} must be a nonempty string.', details={'field': key})
        current = self.read()
        if not isinstance(expected_revision, str) or expected_revision != current['revision']:
            raise ReadError('CONFLICT', 'Preferences changed since you read them; read them again with get_preferences.',
                            retryable=True, details={'revision': current['revision']})
        try:
            self.save(dict(patch, expected_fields={key: current[key] for key in patch}))
        except DomainError as error:
            conflict = error.code == 'CONFLICT'
            raise ReadError('CONFLICT' if conflict else 'VALIDATION_ERROR', error.message, retryable=conflict)
        data = self.read()
        return data | {'changed': sorted(key for key in patch if patch[key] != current[key])}

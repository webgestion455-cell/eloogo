import Config
config :beamflare,
  entrypoint: ElooGoElixirWorker,
  max_effect_rounds: 2,
  max_effects_per_round: 16,
  max_request_body_bytes: 8_192,
  max_effect_body_bytes: 16_384,
  max_wasi_output_bytes: 65_536

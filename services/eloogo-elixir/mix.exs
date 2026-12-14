defmodule ElooGoElixir.MixProject do
  use Mix.Project
  def project do
    [app: :eloogo_elixir, version: "1.0.0", elixir: "~> 1.17", deps: [{:beamflare, "~> 0.1.0"}]]
  end
end

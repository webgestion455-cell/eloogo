#!/usr/bin/env python3
"""Patch Beamflare 0.1.0 to inspect host BEAM metadata, not AtomVM's packed BEAM files.

AtomVM's bundled stdlib BEAM files are runtime artifacts and are not readable by
OTP's :beam_lib parser. Resolve the same runtime module names against the
matching host OTP/Elixir code paths for the compatibility export index.
"""
from pathlib import Path

target = Path("services/eloogo-elixir/deps/beamflare/lib/beamflare/compatibility.ex")
if not target.is_file():
    raise SystemExit(f"Beamflare source not found: {target}")

source = target.read_text()
old = '''    runtime_paths =
      stdlib_dir
      |> File.ls!()
      |> Enum.filter(&String.ends_with?(&1, ".beam"))
      |> Enum.map(&Path.join(stdlib_dir, &1))

    exports = export_index(runtime_paths ++ paths)
'''
new = '''    runtime_modules =
      stdlib_dir
      |> File.ls!()
      |> Enum.filter(&String.ends_with?(&1, ".beam"))

    host_code_paths = :code.get_path() |> Enum.map(&List.to_string/1)

    runtime_paths =
      Enum.flat_map(runtime_modules, fn filename ->
        Enum.find_value(host_code_paths, [], fn code_path ->
          candidate = Path.join(code_path, filename)
          if File.regular?(candidate), do: [candidate], else: nil
        end)
      end)

    exports = export_index(runtime_paths ++ paths)
'''
if new in source:
    print("Beamflare compatibility patch already applied.")
elif old in source:
    target.write_text(source.replace(old, new, 1))
    print("Patched Beamflare runtime export scanner.")
else:
    raise SystemExit("Beamflare source differs from the expected 0.1.0 implementation; refusing an unsafe patch.")

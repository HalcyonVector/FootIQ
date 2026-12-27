"""Who a player combines with."""

from flask import jsonify

from server import _CACHE_MAX, _body, _chart_cache, _fail, _int, _need, app, cached_json


@app.route("/api/linkup-teammates", methods=["POST"])
@cached_json
def api_linkup_teammates():
    try:
        body = _body()
        player_id = _int(_need(body, "player_id"), "player_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")

        from core.advanced.store import get_linkup_pairs

        ws_id = int(player_id)
        teammates = [
            {"teammate_id": int(r["receiver_id"]), "name": r["receiver_name"], "pass_count": int(r["count"])}
            for r in get_linkup_pairs(ws_id, league, season)[:10]
        ]
        if not teammates:
            return jsonify({"teammates": []})
        return jsonify({"player_whoscored_id": ws_id, "teammates": teammates})
    except Exception as e:
        return _fail(e)


@app.route("/api/linkup-detail", methods=["POST"])
@cached_json
def api_linkup_detail():
    try:
        body = _body()
        passer_id = _int(_need(body, "passer_id"), "passer_id")
        teammate_id = _int(_need(body, "teammate_id"), "teammate_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")

        from core.advanced.store import get_linkup_pairs, get_linkup_receptions

        match = get_linkup_pairs(passer_id, league, season, receiver_id=teammate_id)
        if not match:
            return jsonify({"error": "No data for this pair"}), 404
        pair = match[0]

        receptions = get_linkup_receptions(passer_id, teammate_id, league, season)
        if not receptions:
            return jsonify({"error": "No data for this pair"}), 404

        import collections

        counts = collections.Counter(r["outcome"] for r in receptions)

        cache_key = ("linkup", passer_id, teammate_id, league, season)
        if cache_key not in _chart_cache:
            from visuals import specs as _specs

            spec = _specs.linkup_map(pair["passer_name"], receptions)
            if len(_chart_cache) >= _CACHE_MAX:
                _chart_cache.pop(next(iter(_chart_cache)))
            _chart_cache[cache_key] = spec
        else:
            spec = _chart_cache[cache_key]

        return jsonify(
            {
                "stats": {
                    "prog_passes": counts.get("prog_pass", 0),
                    "prog_carries": counts.get("prog_carry", 0),
                    "take_ons_won": counts.get("takeon_won", 0),
                    "take_ons_lost": counts.get("takeon_lost", 0),
                    "shots": counts.get("shot", 0),
                    "receptions": len(receptions),
                },
                "spec": spec,
            }
        )
    except Exception as e:
        return _fail(e)

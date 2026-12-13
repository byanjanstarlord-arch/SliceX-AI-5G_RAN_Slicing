"""SQLite WAL persistence layer for immutable scenarios, runs, events, decisions, benchmarks, and reports."""

from __future__ import annotations

import hashlib
import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import Column, DateTime, Float, Integer, String, Text, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from slicex.models.entities import Scenario


class Base(DeclarativeBase):
    pass


class ScenarioRow(Base):
    __tablename__ = "scenarios"
    scenario_id = Column(String(128), primary_key=True)
    name = Column(String(256), nullable=False)
    mode = Column(String(32), nullable=False)
    description = Column(Text, default="")
    latest_version = Column(Integer, default=1)
    created_at = Column(DateTime, nullable=False)
    updated_at = Column(DateTime, nullable=False)


class ScenarioVersionRow(Base):
    __tablename__ = "scenario_versions"
    version_id = Column(String(128), primary_key=True)
    scenario_id = Column(String(128), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    schema_version = Column(String(32), nullable=False)
    content_hash = Column(String(64), nullable=False)
    parent_version = Column(Integer, nullable=True)
    config_json = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False)


class SimulationRunRow(Base):
    __tablename__ = "simulation_runs"
    run_id = Column(String(128), primary_key=True)
    mode = Column(String(32), nullable=False)
    scenario_id = Column(String(128), nullable=False, index=True)
    scenario_version = Column(Integer, nullable=False)
    config_hash = Column(String(64), nullable=False)
    trace_hash = Column(String(64), nullable=True)
    allocator = Column(String(64), nullable=False)
    seed = Column(Integer, nullable=False)
    status = Column(String(32), nullable=False)
    engine_version = Column(String(32), nullable=False)
    data_origin = Column(String(64), nullable=False)
    provenance_json = Column(Text, nullable=False)
    metrics_json = Column(Text, nullable=False)
    artifact_path = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False)


class TraceArtifactRow(Base):
    __tablename__ = "trace_artifacts"
    trace_hash = Column(String(64), primary_key=True)
    mode = Column(String(32), nullable=False)
    scenario_id = Column(String(128), nullable=False)
    seed = Column(Integer, nullable=False)
    schema_version = Column(String(32), nullable=False)
    artifact_path = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False)


class MetricSampleRow(Base):
    __tablename__ = "metric_samples"
    id = Column(Integer, primary_key=True, autoincrement=True)
    run_id = Column(String(128), nullable=False, index=True)
    tick = Column(Integer, nullable=False)
    metric_key = Column(String(64), nullable=False)
    value = Column(Float, nullable=False)
    unit = Column(String(32), nullable=False)
    entity_id = Column(String(64), nullable=False)
    aggregation_context = Column(String(64), default="per_tick")


class SimulationEventRow(Base):
    __tablename__ = "simulation_events"
    id = Column(Integer, primary_key=True, autoincrement=True)
    run_id = Column(String(128), nullable=False, index=True)
    tick = Column(Integer, nullable=False)
    simulated_time_s = Column(Float, nullable=False)
    event_class = Column(String(32), nullable=False)
    event_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), nullable=False)
    payload_json = Column(Text, nullable=False)
    severity = Column(String(16), nullable=False)


class DecisionRecordRow(Base):
    __tablename__ = "decision_records"
    decision_id = Column(String(160), primary_key=True)
    run_id = Column(String(128), nullable=False, index=True)
    tower_id = Column(String(64), nullable=False)
    zone_id = Column(String(64), nullable=False)
    tick = Column(Integer, nullable=False)
    payload_json = Column(Text, nullable=False)


class BenchmarkResultRow(Base):
    __tablename__ = "benchmark_results"
    benchmark_id = Column(String(128), primary_key=True)
    suite = Column(String(64), nullable=False)
    seeds_json = Column(Text, nullable=False)
    summary_json = Column(Text, nullable=False)
    provenance_json = Column(Text, nullable=False)
    artifact_json_path = Column(Text, nullable=True)
    artifact_csv_path = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False)


class ModelArtifactRow(Base):
    __tablename__ = "model_artifact_metadata"
    id = Column(Integer, primary_key=True, autoincrement=True)
    model_id = Column(String(128), nullable=False)
    version = Column(String(64), nullable=False)
    model_role = Column(String(64), nullable=False)
    checksum_sha256 = Column(String(64), nullable=False)
    promotion_status = Column(String(32), nullable=False)
    metadata_json = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False)


class ReportArtifactRow(Base):
    __tablename__ = "report_artifacts"
    report_id = Column(String(128), primary_key=True)
    run_id = Column(String(128), nullable=False, index=True)
    format = Column(String(16), nullable=False)
    file_path = Column(Text, nullable=False)
    checksum_sha256 = Column(String(64), nullable=False)
    provenance_json = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False)


class SliceXDatabase:
    """Thread-safe SQLite WAL persistence wrapper for SliceX AI."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        raw_path = db_path or os.environ.get("SLICEX_DB_PATH", "data/slicex.db")
        self.db_path = Path(raw_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.engine = create_engine(
            f"sqlite:///{self.db_path.as_posix()}",
            connect_args={"check_same_thread": False},
        )

        @event.listens_for(self.engine, "connect")
        def _set_sqlite_wal(dbapi_conn, _conn_record):
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA journal_mode=WAL;")
            cur.execute("PRAGMA synchronous=NORMAL;")
            cur.close()

        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, expire_on_commit=False)

    def session(self) -> Session:
        return self.SessionLocal()

    def save_scenario_version(self, scenario: Scenario, extra_config: dict[str, Any] | None = None) -> ScenarioVersionRow:
        """Create or append an immutable scenario version without modifying older versions."""
        now = datetime.now(timezone.utc)
        payload = {"scenario": scenario.model_dump(), "extra": extra_config or {}}
        blob = json.dumps(payload, sort_keys=True)
        c_hash = hashlib.sha256(blob.encode("utf-8")).hexdigest()

        with self.session() as db:
            sc_row = db.get(ScenarioRow, scenario.scenario_id)
            if sc_row is None:
                new_ver = scenario.version
                sc_row = ScenarioRow(
                    scenario_id=scenario.scenario_id,
                    name=scenario.name,
                    mode=scenario.mode,
                    description=scenario.description,
                    latest_version=new_ver,
                    created_at=now,
                    updated_at=now,
                )
                db.add(sc_row)
                parent_ver = None
            else:
                # Check if latest version already has identical content hash
                existing = (
                    db.query(ScenarioVersionRow)
                    .filter(
                        ScenarioVersionRow.scenario_id == scenario.scenario_id,
                        ScenarioVersionRow.version == sc_row.latest_version,
                    )
                    .first()
                )
                if existing is not None and existing.content_hash == c_hash:
                    return existing
                parent_ver = sc_row.latest_version
                new_ver = parent_ver + 1
                sc_row.name = scenario.name
                sc_row.description = scenario.description
                sc_row.latest_version = new_ver
                sc_row.updated_at = now

            ver_row = ScenarioVersionRow(
                version_id=f"{scenario.scenario_id}-v{new_ver}",
                scenario_id=scenario.scenario_id,
                version=new_ver,
                schema_version="2.0.0",
                content_hash=c_hash,
                parent_version=parent_ver,
                config_json=blob,
                created_at=now,
            )
            db.add(ver_row)
            db.commit()
            db.refresh(ver_row)
            return ver_row

    def list_scenarios(self, mode: str | None = None) -> list[dict[str, Any]]:
        with self.session() as db:
            q = db.query(ScenarioRow)
            if mode:
                q = q.filter(ScenarioRow.mode == mode)
            rows = q.order_by(ScenarioRow.updated_at.desc()).all()
            out = []
            for r in rows:
                ver = (
                    db.query(ScenarioVersionRow)
                    .filter(
                        ScenarioVersionRow.scenario_id == r.scenario_id,
                        ScenarioVersionRow.version == r.latest_version,
                    )
                    .first()
                )
                cfg = json.loads(ver.config_json) if ver else {}
                out.append(
                    {
                        "scenario_id": r.scenario_id,
                        "name": r.name,
                        "mode": r.mode,
                        "description": r.description,
                        "latest_version": r.latest_version,
                        "content_hash": ver.content_hash if ver else "",
                        "scenario": cfg.get("scenario"),
                        "extra": cfg.get("extra", {}),
                    }
                )
            return out

    def get_scenario_version(self, scenario_id: str, version: int | None = None) -> dict[str, Any] | None:
        with self.session() as db:
            q = db.query(ScenarioVersionRow).filter(ScenarioVersionRow.scenario_id == scenario_id)
            if version is not None:
                q = q.filter(ScenarioVersionRow.version == version)
            else:
                q = q.order_by(ScenarioVersionRow.version.desc())
            ver = q.first()
            if ver is None:
                return None
            return {
                "version_id": ver.version_id,
                "scenario_id": ver.scenario_id,
                "version": ver.version,
                "content_hash": ver.content_hash,
                "parent_version": ver.parent_version,
                **json.loads(ver.config_json),
            }

    def save_simulation_run(
        self,
        run_id: str,
        mode: str,
        scenario_id: str,
        scenario_version: int,
        trace_hash: str | None,
        allocator: str,
        seed: int,
        status: str,
        provenance: dict[str, Any],
        metrics: dict[str, Any],
        data_origin: str,
        artifact_path: str | None = None,
        decision_records: list[dict[str, Any]] | None = None,
    ) -> None:
        now = datetime.now(timezone.utc)
        with self.session() as db:
            if trace_hash and db.get(TraceArtifactRow, trace_hash) is None:
                db.add(
                    TraceArtifactRow(
                        trace_hash=trace_hash,
                        mode=mode,
                        scenario_id=scenario_id,
                        seed=seed,
                        schema_version="2.0.0",
                        artifact_path=artifact_path,
                        created_at=now,
                    )
                )
            row = SimulationRunRow(
                run_id=run_id,
                mode=mode,
                scenario_id=scenario_id,
                scenario_version=scenario_version,
                config_hash=str(provenance.get("config_hash", "")),
                trace_hash=trace_hash,
                allocator=allocator,
                seed=seed,
                status=status,
                engine_version=str(provenance.get("engine_version", "2.0.0")),
                data_origin=data_origin,
                provenance_json=json.dumps(provenance),
                metrics_json=json.dumps(metrics),
                artifact_path=artifact_path,
                created_at=now,
            )
            db.merge(row)

            if decision_records:
                for dec in decision_records[:250]:
                    did = str(dec.get("decision_id", f"{run_id}-{uuid.uuid4().hex[:6]}"))
                    db.merge(
                        DecisionRecordRow(
                            decision_id=did,
                            run_id=run_id,
                            tower_id=str(dec.get("tower_id", "")),
                            zone_id=str(dec.get("zone_id", "")),
                            tick=int(dec.get("tick", 0)),
                            payload_json=json.dumps(dec),
                        )
                    )
            db.commit()

    def list_runs(self, mode: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        with self.session() as db:
            q = db.query(SimulationRunRow)
            if mode:
                q = q.filter(SimulationRunRow.mode == mode)
            rows = q.order_by(SimulationRunRow.created_at.desc()).limit(limit).all()
            return [
                {
                    "run_id": r.run_id,
                    "mode": r.mode,
                    "scenario_id": r.scenario_id,
                    "scenario_version": r.scenario_version,
                    "config_hash": r.config_hash,
                    "trace_hash": r.trace_hash,
                    "allocator": r.allocator,
                    "seed": r.seed,
                    "status": r.status,
                    "engine_version": r.engine_version,
                    "data_origin": r.data_origin,
                    "metrics": json.loads(r.metrics_json),
                    "provenance": json.loads(r.provenance_json),
                    "artifact_path": r.artifact_path,
                    "created_at": r.created_at.isoformat(),
                }
                for r in rows
            ]

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        with self.session() as db:
            r = db.get(SimulationRunRow, run_id)
            if r is None:
                return None
            return {
                "run_id": r.run_id,
                "mode": r.mode,
                "scenario_id": r.scenario_id,
                "scenario_version": r.scenario_version,
                "config_hash": r.config_hash,
                "trace_hash": r.trace_hash,
                "allocator": r.allocator,
                "seed": r.seed,
                "status": r.status,
                "engine_version": r.engine_version,
                "data_origin": r.data_origin,
                "metrics": json.loads(r.metrics_json),
                "provenance": json.loads(r.provenance_json),
                "artifact_path": r.artifact_path,
                "created_at": r.created_at.isoformat(),
            }

    def save_benchmark_result(
        self,
        benchmark_id: str,
        suite: str,
        seeds: list[int],
        summary: dict[str, Any],
        provenance: dict[str, Any],
        json_path: str | None = None,
        csv_path: str | None = None,
    ) -> None:
        now = datetime.now(timezone.utc)
        with self.session() as db:
            db.add(
                BenchmarkResultRow(
                    benchmark_id=benchmark_id,
                    suite=suite,
                    seeds_json=json.dumps(seeds),
                    summary_json=json.dumps(summary),
                    provenance_json=json.dumps(provenance),
                    artifact_json_path=json_path,
                    artifact_csv_path=csv_path,
                    created_at=now,
                )
            )
            db.commit()

    def list_benchmarks(self, suite: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
        with self.session() as db:
            q = db.query(BenchmarkResultRow)
            if suite:
                q = q.filter(BenchmarkResultRow.suite == suite)
            rows = q.order_by(BenchmarkResultRow.created_at.desc()).limit(limit).all()
            return [
                {
                    "benchmark_id": r.benchmark_id,
                    "suite": r.suite,
                    "seeds": json.loads(r.seeds_json),
                    "summary": json.loads(r.summary_json),
                    "provenance": json.loads(r.provenance_json),
                    "artifact_json_path": r.artifact_json_path,
                    "artifact_csv_path": r.artifact_csv_path,
                    "created_at": r.created_at.isoformat(),
                }
                for r in rows
            ]

    def save_report_artifact(
        self,
        report_id: str,
        run_id: str,
        fmt: str,
        file_path: str,
        checksum: str,
        provenance: dict[str, Any],
    ) -> None:
        with self.session() as db:
            db.merge(
                ReportArtifactRow(
                    report_id=report_id,
                    run_id=run_id,
                    format=fmt,
                    file_path=file_path,
                    checksum_sha256=checksum,
                    provenance_json=json.dumps(provenance),
                    created_at=datetime.now(timezone.utc),
                )
            )
            db.commit()

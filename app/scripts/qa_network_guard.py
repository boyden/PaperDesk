"""Loaded only by run_qa.py: mock-only API tests cannot open TCP connections."""
import socket


def pytest_configure(config):
    original_connect = socket.socket.connect
    original_connect_ex = socket.socket.connect_ex

    def guarded(original):
        def connect(sock, address):
            if sock.family in (socket.AF_INET, socket.AF_INET6):
                raise RuntimeError('QA forbids real network connections; mock the transport')
            return original(sock, address)
        return connect

    socket.socket.connect = guarded(original_connect)
    socket.socket.connect_ex = guarded(original_connect_ex)
    config._qa_socket_originals = (original_connect, original_connect_ex)


def pytest_unconfigure(config):
    originals = getattr(config, '_qa_socket_originals', None)
    if originals:
        socket.socket.connect, socket.socket.connect_ex = originals

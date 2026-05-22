import unittest
from unittest.mock import patch, MagicMock
import httpx
import os
import sys

# Add backend directory to path
BACKEND_DIR = os.path.dirname(os.path.dirname(__file__))
sys.path.append(BACKEND_DIR)
os.chdir(BACKEND_DIR)

from podcast_content import _extract_remote_text_with_diagnostics

class TestSSRFPodcast(unittest.TestCase):

    @patch('podcast_content.socket.gethostbyname')
    def test_ssrf_blocks_private_ip(self, mock_gethostbyname):
        # Mock gethostbyname to return a private IP
        mock_gethostbyname.return_value = '192.168.1.1'

        text, details = _extract_remote_text_with_diagnostics('http://internal.service.local/data')

        self.assertIsNone(text)
        self.assertEqual(details['failure_reason'], 'source_fetch_validation_error:blocked_ip')

    @patch('podcast_content.socket.gethostbyname')
    def test_ssrf_blocks_loopback_ip(self, mock_gethostbyname):
        # Mock gethostbyname to return a loopback IP
        mock_gethostbyname.return_value = '127.0.0.1'

        text, details = _extract_remote_text_with_diagnostics('http://localhost/admin')

        self.assertIsNone(text)
        self.assertEqual(details['failure_reason'], 'source_fetch_validation_error:blocked_ip')

    @patch('podcast_content.socket.gethostbyname')
    def test_ssrf_blocks_aws_metadata_ip(self, mock_gethostbyname):
        # Mock gethostbyname to return AWS metadata IP (link local)
        mock_gethostbyname.return_value = '169.254.169.254'

        text, details = _extract_remote_text_with_diagnostics('http://169.254.169.254/latest/meta-data/')

        self.assertIsNone(text)
        self.assertEqual(details['failure_reason'], 'source_fetch_validation_error:blocked_ip')

    @patch('podcast_content.socket.gethostbyname')
    def test_ssrf_blocks_unspecified_ip(self, mock_gethostbyname):
        # Mock gethostbyname to return 0.0.0.0
        mock_gethostbyname.return_value = '0.0.0.0'

        text, details = _extract_remote_text_with_diagnostics('http://0.0.0.0/admin')

        self.assertIsNone(text)
        self.assertEqual(details['failure_reason'], 'source_fetch_validation_error:blocked_ip')

    @patch('podcast_content.socket.gethostbyname')
    @patch('podcast_content.httpx.Client.get')
    def test_ssrf_allows_public_ip(self, mock_get, mock_gethostbyname):
        # Mock gethostbyname to return a public IP
        mock_gethostbyname.return_value = '93.184.216.34' # example.com

        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.headers = {'content-type': 'text/html'}
        mock_response.text = '<html><body>Hello World</body></html>'
        mock_response.content = b'<html><body>Hello World</body></html>'
        mock_response.url = 'http://example.com'
        mock_get.return_value = mock_response

        text, details = _extract_remote_text_with_diagnostics('http://example.com')

        self.assertEqual(text, 'Hello World')
        self.assertIsNone(details['failure_reason'])

    @patch('podcast_content.socket.gethostbyname')
    @patch('podcast_content.httpx.Client.get')
    def test_ssrf_redirect_to_private_ip(self, mock_get, mock_gethostbyname):
        # First call returns public IP, second call returns private IP
        mock_gethostbyname.side_effect = ['93.184.216.34', '169.254.169.254']

        mock_response_redirect = MagicMock()
        mock_response_redirect.status_code = 302
        mock_response_redirect.headers = {'Location': 'http://169.254.169.254/latest/meta-data/'}

        mock_get.return_value = mock_response_redirect

        text, details = _extract_remote_text_with_diagnostics('http://example.com')

        self.assertIsNone(text)
        self.assertEqual(details['failure_reason'], 'source_fetch_validation_error:blocked_ip')

if __name__ == '__main__':
    unittest.main()

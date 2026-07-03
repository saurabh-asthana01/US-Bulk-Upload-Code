function getBasicAuthHeader() {
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  const token = btoa(`${username}:${password}`);
  return `Basic ${token}`;
}

function showResult(message, data, isError = false) {
  const statusBox = document.getElementById('status');
  const resultBox = document.getElementById('resultBox');
  const resultSection = document.getElementById('result');

  statusBox.textContent = message;
  resultSection.classList.remove('hidden');
  resultBox.textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);

  if (isError) {
    statusBox.style.color = 'red';
  } else {
    statusBox.style.color = 'green';
  }
}

document.getElementById('uploadBtn').addEventListener('click', async () => {
  const fileInput = document.getElementById('fileInput');

  if (!fileInput.files.length) {
    showResult('Please select a file first.', 'No file selected.', true);
    return;
  }

  const file = fileInput.files[0];
  const formData = new FormData();
  formData.append('file', file);

  showResult('Uploading and processing...', '');

  try {
    const response = await fetch('/uploadFile', {
      method: 'POST',
      headers: {
        'Authorization': getBasicAuthHeader()
      },
      body: formData
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data?.error || data?.message || 'Upload failed');
    }

    showResult('Processing completed.', data);

  } catch (err) {
    showResult(`Error: ${err.message}`, err.stack || err.message, true);
  }
});

document.getElementById('sftpBtn').addEventListener('click', async () => {
  showResult('Triggering SFTP processing...', '');

  try {
    const response = await fetch('/odata/v4/feedback/triggerProcessing', {
      method: 'POST',
      headers: {
        'Authorization': getBasicAuthHeader(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data?.error?.message || data?.error || data?.message || 'SFTP trigger failed');
    }

    showResult('SFTP processing completed.', data);

  } catch (err) {
    showResult(`Error: ${err.message}`, err.stack || err.message, true);
  }
});
package proxy

import (
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// Транспорт настроен явно. У http.DefaultTransport MaxIdleConnsPerHost = 2,
// поэтому под нагрузкой шлюз закрывал и открывал TCP-соединение почти на
// каждый запрос: при 200 запросах в секунду это давало хвосты задержек в
// секунды при незагруженном процессоре узла.
var httpClient = &http.Client{
	Timeout: 30 * time.Second,
	Transport: &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: (&net.Dialer{
			Timeout:   5 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		MaxIdleConns:          512,
		MaxIdleConnsPerHost:   128, // столько соединений держим живыми к каждому сервису
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   5 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		ForceAttemptHTTP2:     true,
	},
}

func ProxyRequest(targetURL string, c *gin.Context) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": gin.H{"code": "BAD_REQUEST", "message": "Failed to read request body"}})
		return
	}
	defer c.Request.Body.Close()

	req, err := http.NewRequest(c.Request.Method, targetURL+c.Request.URL.Path, strings.NewReader(string(body)))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "PROXY_ERROR", "message": "Failed to create request"}})
		return
	}

	if c.Request.URL.RawQuery != "" {
		req.URL.RawQuery = c.Request.URL.RawQuery
	}

	for key, values := range c.Request.Header {
		for _, value := range values {
			req.Header.Add(key, value)
		}
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"code": "UPSTREAM_ERROR", "message": "Service unavailable: " + err.Error()}})
		return
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "PROXY_ERROR", "message": "Failed to read response"}})
		return
	}

	for key, values := range resp.Header {
		for _, value := range values {
			if key != "Content-Length" {
				c.Writer.Header().Add(key, value)
			}
		}
	}

	c.Writer.WriteHeader(resp.StatusCode)
	c.Writer.Write(respBody)
}

func ProxyMultipart(targetURL string, c *gin.Context) {
	req, err := http.NewRequest(c.Request.Method, targetURL+c.Request.URL.Path, c.Request.Body)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "PROXY_ERROR", "message": "Failed to create request"}})
		return
	}

	if c.Request.URL.RawQuery != "" {
		req.URL.RawQuery = c.Request.URL.RawQuery
	}

	req.Header = c.Request.Header.Clone()
	req.ContentLength = c.Request.ContentLength

	resp, err := httpClient.Do(req)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"code": "UPSTREAM_ERROR", "message": "Service unavailable: " + err.Error()}})
		return
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "PROXY_ERROR", "message": "Failed to read response"}})
		return
	}

	for key, values := range resp.Header {
		for _, value := range values {
			if key != "Content-Length" {
				c.Writer.Header().Add(key, value)
			}
		}
	}

	c.Writer.WriteHeader(resp.StatusCode)
	c.Writer.Write(respBody)
}
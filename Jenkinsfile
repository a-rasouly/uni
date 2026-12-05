pipeline {
    agent any

    environment {
        IMAGE_NAME = 'task-backend'
        CONTAINER_NAME = 'task-backend-ci-smoke'
        APP_PORT = '3000'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Install Dependencies') {
            steps {
                sh 'npm ci'
            }
        }

        stage('Security Dependency Audit') {
            steps {
                sh 'npm audit --audit-level=high'
            }
        }

        stage('Automated Test Gate') {
            steps {
                // Pipeline aborts immediately if any test exits with non-zero status
                sh 'npm run test:coverage'
            }
        }

        stage('Docker Image Build') {
            steps {
                sh "docker build -t ${IMAGE_NAME}:${env.BUILD_NUMBER} -t ${IMAGE_NAME}:latest ."
            }
        }

        stage('Container Smoke Verification') {
            steps {
                script {
                    try {
                        sh "docker run -d -p ${APP_PORT}:${APP_PORT} --name ${CONTAINER_NAME} ${IMAGE_NAME}:${env.BUILD_NUMBER}"
                        sh 'sleep 3'
                        sh "curl --fail --silent http://localhost:${APP_PORT}/health"
                    } finally {
                        sh "docker stop ${CONTAINER_NAME} || true"
                        sh "docker rm ${CONTAINER_NAME} || true"
                    }
                }
            }
        }
    }

    post {
        failure {
            echo 'Pipeline failed: Test Failure Gate or Container Smoke Verification did not pass. Docker image release blocked.'
        }
        success {
            echo "Pipeline succeeded: Image ${IMAGE_NAME}:${env.BUILD_NUMBER} tested and verified."
        }
    }
}
